'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { AgentBlock, Button, DataTable, MetricTile, StatusBadge, type RunStatus } from 'tabular-ui';
import { clock, formatCell, money } from '@/lib/client/format';
import type { Decision } from '@/lib/client/useTerminal';
import type { Column, Row, SourceRow, Worksheet } from '@/lib/claims/types';

const ROW_H = 28;
const PAD_X = 8;

/**
 * Codes, dates and amounts get exactly the width their longest value needs;
 * the one free-text column takes what's left. The screen is a portrait CRT,
 * about 400px of table, so nothing may scroll sideways.
 */
function fitWidth(c: Column, rows: Row[]): number | undefined {
  if (c.width) return c.width;
  if (!c.mono && !c.numeric && !c.status) return undefined;
  if (c.status) return 104;
  const longest = rows.reduce((n, r) => Math.max(n, formatCell(r[c.key], c).length), c.label.length);
  const perChar = c.mono ? 7.3 : 6.7;
  return Math.ceil(longest * perChar + PAD_X * 2 + 2);
}

export function SheetTable({ columns, rows, onRow, maxRows = 9 }: { columns: Column[]; rows: Row[]; onRow?: (id: string) => void; maxRows?: number }) {
  const defs = useMemo<ColumnDef<Row, unknown>[]>(
    () =>
      columns.map((c) => ({
        accessorKey: c.key,
        header: c.label,
        ...(fitWidth(c, rows) ? { size: fitWidth(c, rows) } : {}),
        meta: { align: c.numeric ? 'numeric' : 'text', content: c.mono ? 'mono' : 'text' },
        cell: ({ row }) => {
          const v = row.original[c.key];
          if (c.status && typeof v === 'string')
            return <StatusBadge status={v as RunStatus}>{c.labelKey ? String(row.original[c.labelKey] ?? '') || undefined : undefined}</StatusBadge>;
          const text = formatCell(v, c);
          // Cells truncate on the narrow screen; the full text stays one hover away.
          const code = c.codeKey ? String(row.original[c.codeKey] ?? '') : '';
          if (code)
            return (
              <span title={`${code} ${text}`}>
                <span className="mr-1.5 font-mono text-xs text-text-secondary">{code}</span>
                {text}
              </span>
            );
          return (
            <span title={text} className={row.original._emphasis ? 'font-semibold text-text-primary' : undefined}>
              {text}
            </span>
          );
        },
      })),
    [columns, rows],
  );
  const height = Math.min(rows.length, maxRows) * ROW_H + 34;
  return (
    <div style={{ height, ['--pad-cell-x' as string]: `${PAD_X}px` }} className="border border-border">
      <DataTable
        columns={defs}
        data={rows}
        onRowClick={onRow ? (r) => onRow(r.original.id) : undefined}
        rowClassName={(r) => (r.original._flag === 'danger' ? 'bg-bg-danger' : r.original._flag === 'warning' ? 'bg-bg-warning' : undefined)}
        tableOptions={{ getRowId: (r) => r.id }}
      />
    </div>
  );
}

type Props = {
  worksheets: Worksheet[];
  sources: Record<string, SourceRow>;
  onCite: (id: string) => void;
  decisions: Record<string, Decision>;
  onDecide: (id: string, kind: Decision['kind'] | null) => void;
};

/**
 * The working papers behind an answer: one tab per tool result, the latest
 * open. A row with a source opens it in the drawer; a proposed entry gets
 * Accept and Reject.
 */
export function WorksheetView({ worksheets, sources, onCite, decisions, onDecide }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  // Working papers start closed so the answer stays the first thing read; a proposal starts open.
  const proposalIdx = worksheets.findIndex((w) => w.proposal);
  const [expanded, setExpanded] = useState(proposalIdx >= 0);
  const idx = open ?? (proposalIdx >= 0 ? proposalIdx : worksheets.length - 1);
  const sheet = worksheets[idx];
  if (!sheet) return null;

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="mt-3 flex w-full items-center justify-between gap-3 border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-border-strong hover:bg-bg-hover"
      >
        <span className="min-w-0 truncate text-[13px] text-text-primary">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-text-secondary">
            {worksheets.length === 1 ? 'Worksheet' : `${worksheets.length} worksheets`}
          </span>{' '}
          · {worksheets.map((w) => w.title.split(',')[0]).join(' · ')}
        </span>
        <span className="shrink-0 text-[12px] text-text-interactive">Show</span>
      </button>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      {worksheets.length > 1 && (
        <div role="tablist" aria-label="Worksheets" className="flex flex-wrap gap-1">
          {worksheets.map((w, i) => (
            <button
              key={i}
              role="tab"
              aria-selected={i === idx}
              onClick={() => setOpen(i)}
              className="max-w-[220px] truncate border px-2 py-0.5 text-left text-[12px] transition-colors aria-selected:border-border-strong aria-selected:bg-surface-raised aria-selected:text-text-primary border-transparent text-text-secondary hover:text-text-primary"
            >
              {w.title}
            </button>
          ))}
        </div>
      )}
      {sheet.proposal ? (
        // Keyed by id: each proposal has its own decision, kept by the terminal
        // so the model and the printout see it too.
        <Proposal key={sheet.proposal.id} sheet={sheet} onCite={onCite} decision={decisions[sheet.proposal.id] ?? null} onDecide={onDecide} />
      ) : (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-mono text-[11px] uppercase tracking-[0.08em] text-text-secondary">{sheet.title}</h3>
            <span className="shrink-0 text-[11px] text-text-tertiary">
              {sheet.rows.length} {sheet.rows.length === 1 ? 'row' : 'rows'}
            </span>
          </div>
          {sheet.metrics && (
            <div className="grid grid-cols-3 gap-2">
              {sheet.metrics.map((m) => (
                <MetricTile key={m.label} size="sm" label={m.label} value={m.count ? m.value.toLocaleString("en-US") : `$${money(m.value)}`} />
              ))}
            </div>
          )}
          <SheetTable columns={sheet.columns} rows={sheet.rows} onRow={(id) => {
            const key = id.split('#')[0];
            if (sources[key]) onCite(key);
          }} />
        </div>
      )}
    </div>
  );
}

function Proposal({
  sheet,
  onCite,
  decision,
  onDecide,
}: {
  sheet: Worksheet;
  onCite: (id: string) => void;
  decision: Decision | null;
  onDecide: (id: string, kind: Decision['kind'] | null) => void;
}) {
  const p = sheet.proposal!;
  // The pressed button unmounts; send focus to the control that replaces it, never to the page.
  const undoRef = useRef<HTMLButtonElement>(null);
  const acceptRef = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const setDecision = (d: { kind: Decision['kind'] } | null) => {
    moved.current = true;
    onDecide(p.id, d?.kind ?? null);
  };
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (decision ? undoRef : acceptRef).current?.focus({ preventScroll: true });
  }, [decision]);
  return (
    <AgentBlock
      authorship={decision ? (decision.kind === 'accepted' ? 'AI · Approved by you' : 'AI · Rejected by you') : 'AI · Awaiting review'}
      meta={decision ? clock(decision.at) : 'proposed'}
      actions={
        decision ? (
          <Button ref={undoRef} size="sm" variant="ghost" onClick={() => setDecision(null)}>
            Undo
          </Button>
        ) : (
          <div className="flex gap-1">
            <Button size="sm" variant="outline" onClick={() => setDecision({ kind: 'rejected' })}>
              Reject
            </Button>
            <Button ref={acceptRef} size="sm" onClick={() => setDecision({ kind: 'accepted' })}>
              Accept
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-2">
        <p className="text-[13px] text-text-primary">
          <button className="font-mono text-text-interactive underline decoration-dotted" onClick={() => onCite(p.id)}>
            {p.id}
          </button>{' '}
          {p.memo}
        </p>
        <p className="text-[12px] text-text-secondary">{p.reason}</p>
        <SheetTable columns={sheet.columns} rows={sheet.rows} />
        <p className="text-[12px] text-text-tertiary" aria-live="polite">
          {decision?.kind === 'accepted'
            ? `You approved ${p.id}. It goes to ${p.approver} for sign-off; nothing changes in the claim system from here.`
            : decision?.kind === 'rejected'
              ? `You rejected ${p.id}. Nothing was sent.`
              : p.note}
        </p>
      </div>
    </AgentBlock>
  );
}
