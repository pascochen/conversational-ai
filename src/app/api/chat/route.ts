import Anthropic from '@anthropic-ai/sdk';
import { SYSTEM_PROMPT } from '@/lib/agent/system';
import { runDemoTurn } from '@/lib/agent/demo';
import { TOOL_DEFINITIONS, runTool, toolLabel, type ToolContext } from '@/lib/ledger/tools';
import type { StreamEvent } from '@/lib/ledger/types';
import { checkLimits } from '@/lib/ratelimit';
import { readBadge } from '@/lib/session';

export const maxDuration = 300;

const MODEL = 'claude-opus-5-5';
const MAX_TOOL_ROUNDS = 8;
const MAX_HISTORY_BYTES = 700_000;
const MAX_MESSAGE_CHARS = 800;

type Body = { message?: unknown; history?: unknown };

export async function POST(req: Request) {
  const badge = await readBadge();
  if (!badge) return Response.json({ error: 'Badge in to use the terminal.' }, { status: 401 });

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return Response.json({ error: 'Request body is not JSON.' }, { status: 400 });
  }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > MAX_MESSAGE_CHARS) {
    return Response.json({ error: `Questions are 1 to ${MAX_MESSAGE_CHARS} characters.` }, { status: 400 });
  }
  const history = parseHistory(body.history);
  if (!history) return Response.json({ error: 'This conversation is too long. Start a new one.' }, { status: 413 });

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  const limit = await checkLimits(`${badge.name}:${badge.empId}`, ip);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      try {
        if (!limit.ok) {
          send({
            t: 'error',
            code: limit.reason,
            message:
              limit.reason === 'budget'
                ? 'The terminal has hit its question limit for today. It resets at midnight UTC.'
                : `You've reached this hour's question limit. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.`,
          });
          return;
        }
        // Count proposals already in the conversation so ids stay unique per chat.
        let proposals = JSON.stringify(history).match(/"PJE-\d{3}"/g)?.length ?? 0;
        const ctx: ToolContext = { nextProposalId: () => `PJE-${String(++proposals).padStart(3, '0')}` };

        if (!process.env.ANTHROPIC_API_KEY) {
          await runDemoTurn(message, ctx, send, req.signal);
          send({ t: 'done', remaining: limit.remaining });
          return;
        }

        const messages = await runAgentTurn(history, message, badge, ctx, send, req.signal);
        send({ t: 'history', messages });
        send({ t: 'done', remaining: limit.remaining });
      } catch (err) {
        if (req.signal.aborted) return;
        console.error('[chat]', err);
        send({ t: 'error', code: 'server', message: errorCopy(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
}

async function runAgentTurn(
  history: Anthropic.Beta.BetaMessageParam[],
  message: string,
  badge: { name: string; dept: string },
  ctx: ToolContext,
  send: (e: StreamEvent) => void,
  signal: AbortSignal,
) {
  const client = new Anthropic();
  // The badge holder rides in the first user turn, not the system prompt, so the system prefix stays cacheable.
  const first = history.length === 0 ? `[Badge: ${badge.name}, ${badge.dept}]\n\n` : '';
  const messages: Anthropic.Beta.BetaMessageParam[] = [...history, { role: 'user', content: first + message }];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const stream = client.beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 16_000,
        system: SYSTEM_PROMPT,
        tools: TOOL_DEFINITIONS,
        messages,
        thinking: { type: 'adaptive', display: 'summarized' },
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { signal },
    );

    for await (const ev of stream) {
      if (ev.type === 'content_block_start' && ev.content_block.type === 'tool_use') {
        send({ t: 'tool', id: ev.content_block.id, name: ev.content_block.name, label: toolLabel(ev.content_block.name, {}) });
      } else if (ev.type === 'content_block_delta') {
        if (ev.delta.type === 'text_delta') send({ t: 'text', d: ev.delta.text });
        else if (ev.delta.type === 'thinking_delta') send({ t: 'thinking', d: ev.delta.thinking });
      }
    }
    const final = await stream.finalMessage();
    messages.push({ role: 'assistant', content: final.content as Anthropic.Beta.BetaContentBlockParam[] });

    if (final.stop_reason === 'refusal') {
      send({ t: 'error', code: 'refused', message: "The model declined this question. Ask about the November close and it'll pick up again." });
      break;
    }
    if (final.stop_reason !== 'tool_use') break;

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const block of final.content) {
      if (block.type !== 'tool_use') continue;
      const started = performance.now();
      const { label, result, isError } = runTool(block.name, block.input, ctx);
      send({
        t: 'tool_done',
        id: block.id,
        label,
        summary: result.summary,
        ms: Math.round(performance.now() - started),
        ok: !isError,
        worksheet: result.worksheet,
        sources: result.sources,
      });
      results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result.forModel), is_error: isError || undefined });
    }
    messages.push({ role: 'user', content: results });
  }
  return messages;
}

function parseHistory(raw: unknown): Anthropic.Beta.BetaMessageParam[] | null {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return null;
  if (JSON.stringify(raw).length > MAX_HISTORY_BYTES) return null;
  const ok = raw.every(
    (m) => m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant') && (typeof m.content === 'string' || Array.isArray(m.content)),
  );
  return ok ? (raw as Anthropic.Beta.BetaMessageParam[]) : null;
}

function errorCopy(err: unknown) {
  if (err instanceof Anthropic.RateLimitError) return 'The model is at capacity. Your question is still in the box. Retry in a minute.';
  if (err instanceof Anthropic.AuthenticationError) return 'The server’s model key was refused. Nothing was sent. The site owner needs to update it.';
  if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach the model. Your question is still in the box. Retry.";
  if (err instanceof Anthropic.APIError) return `The model returned an error (${err.status ?? 'unknown'}). Retry.`;
  return 'The terminal hit an error on the server. Retry.';
}
