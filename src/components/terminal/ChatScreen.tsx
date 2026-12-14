'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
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
  "What's left to close for November?",
  'Reconcile cash to the bank statement',
  'Which expenses ran over budget?',
  'Are we missing any accruals?',
];

type Props = {
  terminal: ReturnType<typeof useTerminal>;
};

export function ChatScreen({ terminal }: Props) {
  const { turns, sources, busy, demo, send, stop, reset } = terminal;
  const composer = useRef<ChatComposerHandle>(null);
  const [cited, setCited] = useState<string | null>(null);
  const onCite = useCallback((id: string) => setCited(id), []);
  const closeSource = useCallback(() => setCited(null), []);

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
              text: hasBody(t) ? <AssistantBody t={t} sources={sources} onCite={onCite} /> : undefined,
            },
      ),
    [turns, sources, onCite],
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-canvas">
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <p className="truncate font-mono text-[11px] uppercase tracking-[0.08em] text-text-secondary">
          General ledger · November 1998 close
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
        label="Conversation with the close assistant"
        empty={
          <div className="space-y-5">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-secondary">Dalton Laserworks, Inc. · Rochester, NY</p>
              <h1 className="mt-3 font-heading text-[30px] leading-[1.1] text-text-primary">November is still open.</h1>
              <p className="mt-2 max-w-[44ch] text-[14px] leading-normal text-text-body">
                The bank statement came in this morning. The close assistant works the ledger with you and shows its work.
              </p>
            </div>
          <ChatStarter
            description="Ask about cash, payables, accruals or budget. Every figure links to the ledger rows behind it."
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
          placeholder="Ask about cash, payables, accruals or variances"
          maxRows={4}
        />
      </div>

      <SourceDrawer source={cited ? (sources[cited] ?? null) : null} onClose={closeSource} />
    </div>
  );
}

/** What each tool is called once it has finished: a noun, so the row reads as a record. */
const DONE_NAME: Record<string, string> = {
  close_status: 'Close checklist',
  trial_balance: 'Trial balance',
  search_ledger: 'Ledger search',
  reconcile_bank: 'Bank rec, 1010',
  variance_report: 'Flux review',
  review_accruals: 'Accrual review',
  draft_journal_entry: 'Journal entry',
};

const hasBody = (t: AssistantTurn) => Boolean(t.text || t.runs.length || t.error || t.status === 'stopped');

function AssistantBody({
  t,
  sources,
  onCite,
}: {
  t: AssistantTurn;
  sources: ReturnType<typeof useTerminal>['sources'];
  onCite: (id: string) => void;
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
        <WorksheetView worksheets={t.worksheets} sources={sources} onCite={onCite} />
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
