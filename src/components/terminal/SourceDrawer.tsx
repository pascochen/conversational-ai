'use client';

import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from '@phosphor-icons/react';
import { IconButton } from 'tabular-ui';
import type { SourceRow } from '@/lib/claims/types';
import { SheetTable } from './WorksheetView';

/**
 * The rows behind a cited id, slid up over the lower half of the screen so
 * the answer that cited them stays readable above.
 */
export function SourceDrawer({ source, onClose }: { source: SourceRow | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = Boolean(source);
  // On close, focus goes back to the citation that opened the drawer, not to the page.
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      const el = opener.current;
      if (el?.isConnected) el.focus({ preventScroll: true });
    };
  }, [open]);
  useEffect(() => {
    if (!source) return;
    // preventScroll: the drawer starts below the screen's clipped edge, and a
    // plain focus() makes Chrome scroll the overflow-hidden screen to reach it,
    // so the whole chat jumped up 350px and slid back as the drawer rose.
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [source, onClose]);

  return (
    <AnimatePresence>
      {source && (
        <motion.section
          key={source.id}
          role="dialog"
          aria-label={`Source ${source.id}`}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 420, damping: 40 }}
          className="absolute inset-x-0 bottom-0 z-20 max-h-[62%] border-t border-border-strong bg-surface-raised shadow-overlay"
        >
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-2.5">
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-text-secondary">
                {source.kind} · {source.id}
              </p>
              <h3 className="truncate text-[14px] text-text-primary">{source.title}</h3>
            </div>
            <IconButton ref={closeRef} aria-label="Close source" onClick={onClose}>
              <X />
            </IconButton>
          </header>
          <div className="p-4">
            <SheetTable columns={source.columns} rows={source.rows} maxRows={8} />
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
