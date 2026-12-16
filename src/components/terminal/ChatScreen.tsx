'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import {
  ChatComposer,
  ChatStarter,
  ChatThread,
  IconButton,
  RunLogRow,
  StatusBadge,
  type ChatComposerHandle,
  type ChatTurn,
} from 'tabular-ui';
import { clock } from '@/lib/client/format';
import type { AssistantTurn, useTerminal } from '@/lib/client/useTerminal';
import { AnswerText } from './AnswerText';
import { SourceDrawer } from './SourceDrawer';
import { WorksheetView } from './WorksheetView';

const SUGGESTIONS = [
  'What needs attention in the queue today?',
  // Named, so a visitor can finish the intake: they don't know who's in the book.
  'Denise Okonjo is on the phone: a tree came down on her car',
  'Is the Dunleavy pipe claim covered?',
  'Who is overloaded, and which files are overdue?',
];

type Props = {
  terminal: ReturnType<typeof useTerminal>;
};

export function ChatScreen({ terminal }: Props) {
  const { turns, sources, busy, demo, decisions, send, stop, reset, decide } = terminal;
  const composer = useRef<ChatComposerHandle>(null);
  const [cited, setCited] = useState<string | null>(null);
  const onCite = useCallback((id: string) => setCited(id), []);
  const closeSource = useCallback(() => setCited(null), []);

  // A question that failed goes back in the box, so sending it again is one key.
  const refilled = useRef<string | null>(null);
  useEffect(() => {
    const last = turns.at(-1);
    const asked = turns.at(-2);
    if (last?.role !== 'assistant' || last.status !== 'error' || asked?.role !== 'user') return;
    if (refilled.current === last.id) return;
    refilled.current = last.id;
    composer.current?.fill(asked.text);
  }, [turns]);

  const chatTurns = useMemo<ChatTurn[]>(
    () =>
      turns.map((t) =>
        t.role === 'user'
          ? { id: t.id, role: 'user', text: t.text }
          : {
              id: t.id,
              role: 'assistant',
              authorship: 'AI',
              meta: clock(t.at),
              startedAt: t.at,
              reasoning: t.thinking
                ? { text: t.thinking, status: t.thinkingSeconds !== undefined || t.text || t.runs.length ? 'done' : 'streaming', durationSeconds: t.thinkingSeconds, startedAt: t.at }
                : undefined,
              text: hasBody(t) ? <AssistantBody t={t} sources={sources} onCite={onCite} decisions={decisions} onDecide={decide} /> : undefined,
            },
      ),
    [turns, sources, onCite, decisions, decide],
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-canvas">
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <p className="truncate font-mono text-[11px] uppercase tracking-[0.08em] text-text-secondary">
          A conversational AI agent on a 1998 claims desk
        </p>
        <div className="flex items-center gap-1.5">
          {demo && <StatusBadge status="stale">Demo answers</StatusBadge>}
          {turns.length > 0 && (
            <IconButton aria-label="Start a new conversation" onClick={reset} disabled={busy}>
              <ArrowCounterClockwise />
            </IconButton>
          )}
        </div>
      </header>

      <ChatThread
        className="min-h-0 flex-1"
        turns={chatTurns}
        busy={busy}
        label="Conversation with the claims assistant"
        empty={
          <div className="space-y-5">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-secondary">Claims Dept. · Mon 12/07/98 · CAT 98-14</p>
              <h1 className="mt-3 font-heading text-[30px] leading-[1.1] text-text-primary"><span className="block">49 open claims.</span><span className="block">11 have no adjuster.</span></h1>
              <p className="mt-2 max-w-[44ch] text-[14px] leading-normal text-text-body">
                Ice storm claims are still coming in, and one adjuster is out on leave. The assistant takes first notice of loss, checks coverage against the policy, and cites the file for every answer.
              </p>
            </div>
          <ChatStarter
            description="Take a new loss, check a claim, or work the queue. Every fact links to the claim file or policy behind it."
            suggestions={SUGGESTIONS}
            onSelect={(q) => composer.current?.fill(q)}
          />
          </div>
        }
      />

      <div className="shrink-0 border-t border-border p-3">
        <ChatComposer
          ref={composer}
          onSend={send}
          busy={busy}
          onStop={stop}
          placeholder="Report a loss, or ask about a claim or policy"
          maxRows={4}
        />
      </div>

      <SourceDrawer source={cited ? (sources[cited] ?? null) : null} onClose={closeSource} />
    </div>
  );
}

/** What each tool is called once it has finished: a noun, so the row reads as a record. */
const DONE_NAME: Record<string, string> = {
  triage_scan: 'Triage',
  claims_queue: 'Queue',
  find_policy: 'Policy lookup',
  get_claim: 'Claim file',
  check_coverage: 'Coverage',
  adjuster_workload: 'Workload',
  draft_fnol: 'First notice',
  propose_action: 'Proposal',
};

const hasBody = (t: AssistantTurn) => Boolean(t.text || t.runs.length || t.error || t.status === 'stopped');

function AssistantBody({
  t,
  sources,
  onCite,
  decisions,
  onDecide,
}: {
  t: AssistantTurn;
  sources: ReturnType<typeof useTerminal>['sources'];
  onCite: (id: string) => void;
  decisions: ReturnType<typeof useTerminal>['decisions'];
  onDecide: ReturnType<typeof useTerminal>['decide'];
}) {
  return (
    <div>
      {t.runs.length > 0 && (
        <div className="mb-3 border border-border bg-surface" aria-label="Work done for this answer">
          {t.runs.map((r) => (
            <RunLogRow
              key={r.id}
              status={r.status === 'running' ? 'agent-working' : r.status}
              name={r.status === 'running' ? r.label : `${DONE_NAME[r.tool] ?? r.tool}: ${r.summary ?? ''}`}
              duration={r.ms !== undefined && r.ms >= 100 ? `${(r.ms / 1000).toFixed(1)}s` : undefined}
            />
          ))}
        </div>
      )}
      {t.text && <AnswerText text={t.text} streaming={t.status === 'streaming'} sources={sources} onCite={onCite} />}
      {t.status !== 'streaming' && t.worksheets.length > 0 && (
        <WorksheetView worksheets={t.worksheets} sources={sources} onCite={onCite} decisions={decisions} onDecide={onDecide} />
      )}
      {t.status === 'stopped' && <p className="mt-2 text-[12px] text-text-tertiary">Stopped. Nothing after this point was read.</p>}
      {t.error && (
        <p role="alert" className="mt-2 border-l-2 border-border-danger pl-2 text-[13px] text-text-danger">
          {t.error}
        </p>
      )}
    </div>
  );
}
