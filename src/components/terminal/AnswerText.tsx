'use client';

import { Fragment, type ReactNode } from 'react';
import type { SourceRow } from '@/lib/claims/types';

type Props = {
  text: string;
  streaming: boolean;
  sources: Record<string, SourceRow>;
  onCite: (id: string) => void;
};

const TAIL = 18;
const ID = '[A-Z]{2,4}-\\d{3,5}(?:\\.\\d)?';
/** A bracketed id or list of ids, [AP-0430] or [BNK-018, BNK-019], or a bare id. */
const CITE = new RegExp(`\\[(${ID}(?:\\s*[,;]\\s*${ID})*)\\]|\\b(${ID})\\b`, 'g');

type Seg = { k: 'text'; s: string; bold: boolean } | { k: 'cite'; id: string };

/** Inline tokens for one block: **bold** and [ID] citations. */
function inline(src: string, known: Record<string, unknown>): Seg[] {
  const out: Seg[] = [];
  const parts = src.split(/(\*\*)/);
  let bold = false;
  for (const part of parts) {
    if (part === '**') {
      bold = !bold;
      continue;
    }
    let last = 0;
    for (const m of part.matchAll(CITE)) {
      // A bare id only links when it is a known source; prose like "KT-7781" stays prose.
      if (m[2] && !known[m[2]]) continue;
      if (m.index! > last) out.push({ k: 'text', s: part.slice(last, m.index), bold });
      for (const id of (m[1] ?? m[2]).split(/\s*[,;]\s*/)) out.push({ k: 'cite', id });
      last = m.index! + m[0].length;
    }
    if (last < part.length) out.push({ k: 'text', s: part.slice(last), bold });
  }
  return out;
}

/**
 * The agent's answer, rendered as it streams. Paragraphs, short lists, bold
 * and citations; nothing else, because the prompt asks for nothing else. The
 * last few characters to arrive glow and settle like phosphor, and a block
 * cursor sits at the end until the turn finishes.
 */
export function AnswerText({ text, streaming, sources, onCite }: Props) {
  // Hide a citation or bold marker that is still arriving.
  const shown = streaming ? text.replace(/\[[A-Z0-9.-]*$/, '').replace(/\*$/, '') : text;
  const tailStart = streaming ? Math.max(0, shown.length - TAIL) : Infinity;
  const blocks = shown.split(/\n{2,}/);
  const starts = blocks.reduce<number[]>((acc, b, i) => [...acc, i === 0 ? 0 : acc[i - 1] + blocks[i - 1].length + 2], []);

  const renderSegs = (segs: Seg[], base: number): ReactNode[] => {
    let pos = base;
    return segs.map((seg, i) => {
      if (seg.k === 'cite') {
        pos += seg.id.length + 2;
        return <Cite key={i} id={seg.id} known={Boolean(sources[seg.id])} onCite={onCite} />;
      }
      const start = pos;
      pos += seg.s.length;
      const Wrap = seg.bold ? 'strong' : Fragment;
      const wrapProps = seg.bold ? { className: 'font-semibold text-text-primary' } : {};
      if (pos <= tailStart) return <Wrap key={i} {...wrapProps}>{seg.s}</Wrap>;
      const cut = Math.max(0, tailStart - start);
      return (
        <Wrap key={i} {...wrapProps}>
          {seg.s.slice(0, cut)}
          <span key={shown.length} className="phosphor-tail">
            {seg.s.slice(cut)}
          </span>
        </Wrap>
      );
    });
  };

  return (
    <div className="space-y-2.5 text-[14px] leading-[1.55] text-text-body">
      {blocks.map((block, bi) => {
        const base = starts[bi];
        const isLast = bi === blocks.length - 1;
        const cursor = streaming && isLast ? <span className="crt-cursor" aria-hidden="true" /> : null;
        const lines = block.split('\n');
        if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
          let lo = base;
          return (
            <ul key={bi} className="list-none space-y-1 pl-0">
              {lines.map((l, li) => {
                const m = l.match(/^\s*[-•]\s+/)!;
                const start = lo + m[0].length;
                lo += l.length + 1;
                return (
                  <li key={li} className="relative pl-4 before:absolute before:left-0 before:text-text-tertiary before:content-['–']">
                    {renderSegs(inline(l.slice(m[0].length), sources), start)}
                    {li === lines.length - 1 && cursor}
                  </li>
                );
              })}
            </ul>
          );
        }
        let lo = base;
        return (
          <p key={bi}>
            {lines.map((l, li) => {
              const start = lo;
              lo += l.length + 1;
              return (
                <Fragment key={li}>
                  {li > 0 && <br />}
                  {renderSegs(inline(l, sources), start)}
                </Fragment>
              );
            })}
            {cursor}
          </p>
        );
      })}
    </div>
  );
}

function Cite({ id, known, onCite }: { id: string; known: boolean; onCite: (id: string) => void }) {
  if (!known) {
    return (
      <span
        className="mx-0.5 inline-flex items-baseline gap-1 border border-dashed border-border-warning px-1 font-mono text-[12px] text-text-warning"
        aria-label={`${id}. Not from a source. Check before you rely on it.`}
      >
        {id}
        <span className="text-[10px] uppercase tracking-wide">no source</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onCite(id)}
      className="ml-1 mr-px inline-flex cursor-pointer items-baseline border border-border bg-surface px-1 font-mono text-[12px] text-text-interactive underline decoration-dotted underline-offset-2 transition-colors hover:border-border-strong hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
      aria-label={`Open source ${id}`}
    >
      {id}
    </button>
  );
}
