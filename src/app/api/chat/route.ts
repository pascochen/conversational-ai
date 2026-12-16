import Anthropic from '@anthropic-ai/sdk';
import { SYSTEM_PROMPT } from '@/lib/agent/system';
import { runDemoTurn } from '@/lib/agent/demo';
import { TOOL_DEFINITIONS, runTool, toolLabel, type ToolContext } from '@/lib/claims/tools';
import type { StreamEvent } from '@/lib/claims/types';
import { checkLimits } from '@/lib/ratelimit';
import { visitorId } from '@/lib/visitor';

export const maxDuration = 300;

const MODEL = 'claude-haiku-5-5';
const MAX_TOOL_ROUNDS = 8;
const MAX_HISTORY_BYTES = 700_000;
const MAX_MESSAGE_CHARS = 800;

type Body = { message?: unknown; history?: unknown; notes?: unknown };

export async function POST(req: Request) {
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
  const note = decisionNote(body.notes);
  const history = parseHistory(body.history);
  if (!history) return Response.json({ error: 'This conversation is too long. Start a new one.' }, { status: 413 });

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  const limit = await checkLimits(await visitorId(), ip);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let sentOutput = false;
      const send = (e: StreamEvent) => {
        if (e.t === 'text' || e.t === 'tool') sentOutput = true;
        controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      };
      try {
        if (!limit.ok) {
          // A visitor over the limit still gets a working desk: scripted answers
          // from the real tools, which cost nothing. The screen badges them.
          await runDemoTurn(message, proposalCtx(history), send, req.signal);
          send({ t: 'done', remaining: 0 });
          return;
        }
        const ctx = proposalCtx(history);

        if (!process.env.ANTHROPIC_API_KEY) {
          await runDemoTurn(message, ctx, send, req.signal);
          send({ t: 'done', remaining: limit.remaining });
          return;
        }

        const messages = await runAgentTurn(history, message + note, ctx, send, req.signal);
        send({ t: 'history', messages });
        send({ t: 'done', remaining: limit.remaining });
      } catch (err) {
        if (req.signal.aborted) return;
        console.error('[chat]', err);
        // The model refused the call before saying anything (spend cap reached,
        // key revoked, overloaded): answer from the script instead of a dead end.
        if (!sentOutput && err instanceof Anthropic.APIError) {
          await runDemoTurn(message, proposalCtx(history), send, req.signal);
          send({ t: 'done', remaining: 0 });
          return;
        }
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
  ctx: ToolContext,
  send: (e: StreamEvent) => void,
  signal: AbortSignal,
) {
  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [...history, { role: 'user', content: message }];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const stream = client.beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 16_000,
        system: SYSTEM_PROMPT,
        tools: TOOL_DEFINITIONS,
        messages,
        thinking: { type: 'adaptive', display: 'summarized' },
        // Multi-step tool use: medium is Haiku 5.5's default, set explicitly.
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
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
      send({ t: 'error', code: 'refused', message: "The model declined this question. Ask about a claim or a policy and it'll pick up again." });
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

/** Proposal ids stay unique per chat: count the ones already in the conversation. */
function proposalCtx(history: Anthropic.Beta.BetaMessageParam[]): ToolContext {
  const seen = JSON.stringify(history);
  const counts = { FNOL: new Set(seen.match(/FNOL-\d{3}/g)).size, ACT: new Set(seen.match(/ACT-\d{3}/g)).size };
  return { nextProposalId: (prefix) => `${prefix}-${String(++counts[prefix]).padStart(3, '0')}` };
}

const VERB = { accepted: 'approved', rejected: 'rejected', undone: 'took back their decision on' } as const;

/**
 * Approvals are made on the screen, not through a tool. The client sends each
 * change once, with the next question; it reaches the model as a line after
 * the question. Ids and verbs are checked, so no free text gets through.
 */
function decisionNote(raw: unknown): string {
  if (!Array.isArray(raw)) return '';
  const lines = raw
    .slice(0, 20)
    .filter((n): n is { id: string; kind: keyof typeof VERB } => n && typeof n.id === 'string' && /^(ACT|FNOL)-\d{3}$/.test(n.id) && n.kind in VERB)
    .map((n) => `the person ${VERB[n.kind]} ${n.id}`);
  return lines.length ? `\n\n(Terminal note: on screen, ${lines.join('; ')}.)` : '';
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
