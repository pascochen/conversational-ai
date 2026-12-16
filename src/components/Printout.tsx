'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { toPng } from 'html-to-image';
import { DownloadSimple, X } from '@phosphor-icons/react';
import { Button, IconButton } from 'tabular-ui';
import { printLine } from '@/lib/client/sound';
import type { Decision, Turn } from '@/lib/client/useTerminal';

const COLS = 64;

function wrap(text: string, width = COLS - 4): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      if ((line + ' ' + word).trim().length > width) {
        out.push(line);
        line = word;
      } else line = (line + ' ' + word).trim();
    }
    if (line) out.push(line);
  }
  return out;
}

function buildLines(turns: Turn[], decisions: Record<string, Decision>): string[] {
  const rule = '='.repeat(COLS);
  const now = new Date();
  const hhmm = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const lines = [
    rule,
    'ROCHESTER LIFE INSURANCE CO.            ROCHESTER, NY',
    'CLAIMS ASSISTANT NOTES                     CAT 98-14',
    `RUN 12/07/98 ${hhmm}                     OPERATOR GUEST`,
    rule,
    '',
  ];
  let n = 0;
  for (const t of turns) {
    if (t.role === 'user') {
      n += 1;
      lines.push(`${String(n).padStart(2, '0')}  Q: ${t.text}`.slice(0, COLS));
      continue;
    }
    if (!t.text) continue;
    for (const r of t.runs) lines.push(`    ${r.status === 'failed' ? 'X' : '✓'} ${r.label}`.slice(0, COLS));
    lines.push('');
    for (const l of wrap(t.text.replace(/\*\*/g, ''))) lines.push(`    ${l}`);
    for (const w of t.worksheets.filter((w) => w.proposal)) {
      const d = decisions[w.proposal!.id];
      const state = d ? (d.kind === 'accepted' ? 'APPROVED' : 'REJECTED') : 'PROPOSED';
      lines.push('', `    ${state} ${w.proposal!.id}  ${w.proposal!.memo}`.slice(0, COLS));
      for (const r of w.rows) {
        const label = `      ${String(r.field).toUpperCase().padEnd(16).slice(0, 16)} `;
        wrap(String(r.value ?? ''), COLS - label.length).forEach((l, i) => lines.push(i ? ' '.repeat(label.length) + l : label + l));
      }
    }
    lines.push('', '-'.repeat(COLS), '');
  }
  lines.push(
    'FICTIONAL INSURER AND CLAIMS. ANSWERS BY AN AI ASSISTANT.',
    'TRY THE DESK: CONVERSATIONALAGENT.APP',
    '*** END OF REPORT ***',
  );
  return lines;
}

/**
 * The findings on greenbar continuous-form paper, fed out line by line, and
 * downloadable as an image: the thing people post.
 */
export function Printout({ turns, decisions, onClose }: { turns: Turn[]; decisions: Record<string, Decision>; onClose: () => void }) {
  const lines = useMemo(() => buildLines(turns, decisions), [turns, decisions]);
  const [reduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [shown, setShown] = useState(() => (reduced ? lines.length : 0));
  const [saving, setSaving] = useState(false);
  const paper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduced) return;
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setShown(i);
      if (i % 2 === 0) printLine();
      if (i >= lines.length) clearInterval(id);
    }, 38);
    return () => clearInterval(id);
  }, [lines, reduced]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function download() {
    if (!paper.current) return;
    setSaving(true);
    try {
      const url = await toPng(paper.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rochester-life-claims-notes.png';
      a.click();
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Printout of the findings"
      className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-[oklch(20%_0.02_250/0.55)] px-4 pb-16 pt-6 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="mb-3 flex w-full max-w-[680px] items-center justify-end gap-2">
        <Button onClick={download} disabled={saving || shown < lines.length}>
          <DownloadSimple aria-hidden="true" />
          {saving ? 'Saving…' : 'Download image'}
        </Button>
        <IconButton aria-label="Close printout" variant="outline" className="bg-surface" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div
        ref={paper}
        className="greenbar relative w-full max-w-[680px] px-[52px] py-8 shadow-overlay"
      >
        <div className="tractor-holes absolute inset-y-0 left-0 w-[30px] border-r border-dashed border-[oklch(80%_0.01_90)]" />
        <div className="tractor-holes absolute inset-y-0 right-0 w-[30px] border-l border-dashed border-[oklch(80%_0.01_90)]" />
        <pre
          className="overflow-hidden whitespace-pre font-mono text-[11.5px] leading-[1.5] text-[oklch(28%_0.03_260)] sm:text-[12.5px]"
          style={{ textShadow: '0.4px 0 0 oklch(28% 0.03 260 / 0.6)' }}
        >
          {lines.slice(0, Math.max(shown, 1)).join('\n')}
        </pre>
      </div>
    </motion.div>
  );
}
