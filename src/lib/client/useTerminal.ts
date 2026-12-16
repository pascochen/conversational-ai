'use client';

import { useCallback, useRef, useState } from 'react';
import type { SourceRow, StreamEvent, Worksheet } from '@/lib/claims/types';

export type Run = {
  id: string;
  tool: string;
  label: string;
  status: 'running' | 'passed' | 'failed';
  summary?: string;
  ms?: number;
  startedAt: number;
};

export type UserTurn = { id: string; role: 'user'; text: string; at: number };
export type AssistantTurn = {
  id: string;
  role: 'assistant';
  at: number;
  thinking: string;
  thinkingSeconds?: number;
  text: string;
  runs: Run[];
  worksheets: Worksheet[];
  status: 'streaming' | 'done' | 'stopped' | 'error';
  error?: string;
};
export type Turn = UserTurn | AssistantTurn;

/** What the person did with a proposal on this screen. Keyed by proposal id (ACT-001, FNOL-001). */
export type Decision = { kind: 'accepted' | 'rejected'; at: number };
export type DecisionNote = { id: string; kind: Decision['kind'] | 'undone' };

const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * The terminal's state: turns, the citable sources gathered so far, and the
 * raw API history the server needs back on the next question. Transport is
 * newline-delimited JSON from /api/chat.
 */
export function useTerminal(opts: { onEvent?: (e: StreamEvent) => void } = {}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sources, setSources] = useState<Record<string, SourceRow>>({});
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const history = useRef<unknown[]>([]);
  // Decisions the model has already been told about, so each is reported once.
  const reported = useRef<Record<string, Decision['kind'] | null>>({});
  const decisionsRef = useRef(decisions);
  decisionsRef.current = decisions;
  const abort = useRef<AbortController | null>(null);
  const onEvent = useRef(opts.onEvent);
  onEvent.current = opts.onEvent;

  const patch = useCallback((id: string, fn: (t: AssistantTurn) => AssistantTurn) => {
    setTurns((ts) => ts.map((t) => (t.id === id && t.role === 'assistant' ? fn(t) : t)));
  }, []);

  const send = useCallback(
    async (text: string) => {
      if (busy) return;
      const aid = uid();
      const started = Date.now();
      setTurns((ts) => [
        ...ts,
        { id: uid(), role: 'user', text, at: started },
        { id: aid, role: 'assistant', at: started, thinking: '', text: '', runs: [], worksheets: [], status: 'streaming' },
      ]);
      setBusy(true);
      const ctrl = new AbortController();
      abort.current = ctrl;
      let thinkingStartedAt: number | null = null;
      let gotHistory = false;

      const closeThinking = () => {
        if (thinkingStartedAt !== null) {
          const secs = Math.max(1, Math.round((Date.now() - thinkingStartedAt) / 1000));
          thinkingStartedAt = null;
          patch(aid, (t) => ({ ...t, thinkingSeconds: (t.thinkingSeconds ?? 0) + secs }));
        }
      };

      try {
        // Approvals happen on this screen, not through a tool, so the model
        // only learns of them here: each change is sent once, with the next question.
        const notes: DecisionNote[] = Object.entries(decisionsRef.current)
          .filter(([id, d]) => reported.current[id] !== d.kind)
          .map(([id, d]) => ({ id, kind: d.kind }));
        for (const id of Object.keys(reported.current))
          if (reported.current[id] && !decisionsRef.current[id]) notes.push({ id, kind: 'undone' });
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, history: history.current, notes }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `The server answered ${res.status}.`);
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const e = JSON.parse(line) as StreamEvent;
            onEvent.current?.(e);
            switch (e.t) {
              case 'thinking':
                thinkingStartedAt ??= Date.now();
                patch(aid, (t) => ({ ...t, thinking: t.thinking + e.d }));
                break;
              case 'text':
                closeThinking();
                patch(aid, (t) => ({ ...t, text: t.text + e.d }));
                break;
              case 'tool':
                closeThinking();
                patch(aid, (t) => ({ ...t, runs: [...t.runs, { id: e.id, tool: e.name, label: e.label, status: 'running', startedAt: Date.now() }] }));
                break;
              case 'tool_done':
                patch(aid, (t) => ({
                  ...t,
                  runs: t.runs.map((r) => (r.id === e.id ? { ...r, label: e.label, status: e.ok ? 'passed' : 'failed', summary: e.summary, ms: Math.max(e.ms, Date.now() - r.startedAt) } : r)),
                  worksheets: e.worksheet ? [...t.worksheets, e.worksheet] : t.worksheets,
                }));
                if (e.sources.length) setSources((s) => Object.assign({}, s, Object.fromEntries(e.sources.map((x) => [x.id, x]))));
                break;
              case 'history':
                history.current = e.messages;
                gotHistory = true;
                setDemo(false);
                for (const n of notes) reported.current[n.id] = n.kind === 'undone' ? null : n.kind;
                break;
              case 'error':
                patch(aid, (t) => ({ ...t, status: 'error', error: e.message }));
                break;
              case 'done':
                if (!gotHistory) setDemo(true);
                break;
            }
          }
        }
        closeThinking();
        patch(aid, (t) => (t.status === 'streaming' ? { ...t, status: 'done' } : t));
      } catch (err) {
        closeThinking();
        if (ctrl.signal.aborted) patch(aid, (t) => ({ ...t, status: 'stopped' }));
        else patch(aid, (t) => ({ ...t, status: 'error', error: failCopy(err) }));
      } finally {
        setBusy(false);
        abort.current = null;
      }
    },
    [busy, patch],
  );

  const stop = useCallback(() => abort.current?.abort(), []);

  const decide = useCallback((id: string, kind: Decision['kind'] | null) => {
    setDecisions((d) => {
      const next = { ...d };
      if (kind) next[id] = { kind, at: Date.now() };
      else delete next[id];
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    abort.current?.abort();
    history.current = [];
    reported.current = {};
    setTurns([]);
    setSources({});
    setDecisions({});
  }, []);

  return { turns, sources, busy, demo, decisions, send, stop, reset, decide };
}

/** A fetch that never reached the server throws a TypeError whose message is the browser's ("Failed to fetch"). */
function failCopy(err: unknown) {
  if (err instanceof TypeError) return "Couldn't reach the terminal's server. Your question is back in the box. Send it again.";
  return err instanceof Error ? err.message : 'The request failed. Send it again.';
}
