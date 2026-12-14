'use client';

import { useCallback, useRef, useState } from 'react';
import type { SourceRow, StreamEvent, Worksheet } from '@/lib/ledger/types';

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
  const history = useRef<unknown[]>([]);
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
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, history: history.current }),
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
        else patch(aid, (t) => ({ ...t, status: 'error', error: err instanceof Error ? err.message : 'The request failed. Retry.' }));
      } finally {
        setBusy(false);
        abort.current = null;
      }
    },
    [busy, patch],
  );

  const stop = useCallback(() => abort.current?.abort(), []);

  const reset = useCallback(() => {
    abort.current?.abort();
    history.current = [];
    setTurns([]);
    setSources({});
  }, []);

  return { turns, sources, busy, demo, send, stop, reset };
}
