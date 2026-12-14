'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { toPng } from 'html-to-image';
import { DownloadSimple, X } from '@phosphor-icons/react';
import { Button, IconButton } from 'tabular-ui';
import { printLine } from '@/lib/client/sound';
import type { Turn } from '@/lib/client/useTerminal';
import type { BadgeInfo } from './terminal/BadgeScreen';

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

function buildLines(turns: Turn[], badge: BadgeInfo): string[] {
  const rule = '='.repeat(COLS);
  const now = new Date();
  const hhmm = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const lines = [
    rule,
    'DALTON LASERWORKS, INC.                 ROCHESTER, NY',
    'CLOSE ASSISTANT FINDINGS               PERIOD 11/1998',
    `RUN 12/02/98 ${hhmm}           OPERATOR ${badge.name.toUpperCase().slice(0, 18)}`,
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
      lines.push('', `    PROPOSED ${w.proposal!.id}  ${w.proposal!.memo}`.slice(0, COLS));
      for (const r of w.rows) {
        const dr = r.debit ? Number(r.debit).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '';
        const cr = r.credit ? Number(r.credit).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '';
        lines.push(`      ${r.account}  ${String(r.name).padEnd(24).slice(0, 24)} ${dr.padStart(12)} ${cr.padStart(12)}`);
      }
    }
    lines.push('', '-'.repeat(COLS), '');
  }
  lines.push(
    `PRINTED BY ${badge.name.toUpperCase()}, ${badge.dept.toUpperCase()}`.slice(0, COLS),
    'FICTIONAL COMPANY AND LEDGER. ANSWERS BY AN AI ASSISTANT.',
    '*** END OF REPORT ***',
  );
  return lines;
}

/**
 * The findings on greenbar continuous-form paper, fed out line by line, and
 * downloadable as an image: the thing people post.
 */
export function Printout({ turns, badge, onClose }: { turns: Turn[]; badge: BadgeInfo; onClose: () => void }) {
  const lines = useMemo(() => buildLines(turns, badge), [turns, badge]);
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
      a.download = `dalton-close-findings-${badge.name.toLowerCase().replace(/\s+/g, '-')}.png`;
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
