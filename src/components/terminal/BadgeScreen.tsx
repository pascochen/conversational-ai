'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { Button, Field, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from 'tabular-ui';

export const DEPARTMENTS = ['Accounts payable', 'Accounts receivable', 'General ledger', 'Treasury', 'Controller'] as const;

export type BadgeInfo = { name: string; dept: string; empId: string };

/**
 * The sign-in, such as it is: a name and a desk. No password, because there
 * is no account. The name labels the session and the printout.
 */
export function BadgeScreen({ onBadge }: { onBadge: (b: BadgeInfo) => void }) {
  const [name, setName] = useState('');
  const [dept, setDept] = useState<string>('General ledger');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch('/api/badge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, dept }),
      });
      const body = (await res.json().catch(() => ({}))) as { badge?: BadgeInfo; error?: string };
      if (!res.ok || !body.badge) throw new Error(body.error ?? 'The badge reader didn’t answer. Retry.');
      onBadge(body.badge);
    } catch (err) {
      setError(err instanceof Error && !/json|fetch/i.test(err.message) ? err.message : 'The badge reader didn’t answer. Your name is still in the box. Retry.');
      setPending(false);
    }
  }

  return (
    <div className="flex h-full flex-col justify-between bg-canvas px-8 py-8 sm:px-10">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-secondary">Dalton Laserworks, Inc. · Accounting network</p>
        <motion.h1
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
          className="mt-6 font-heading text-[34px] leading-[1.08] text-text-primary sm:text-[40px]"
        >
          November is still open.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35, duration: 0.5 }}
          className="mt-3 max-w-[38ch] text-[15px] leading-normal text-text-body"
        >
          The bank statement came in this morning. Badge in, and the close assistant will work the ledger with you, showing every row it reads.
        </motion.p>
      </div>

      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
        className="mt-8 space-y-4"
      >
        <Field label="Name on your badge" error={error ?? undefined} required>
          {(p) => (
            <Input
              {...p}
              autoComplete="given-name"
              maxLength={32}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Pat Moreno"
            />
          )}
        </Field>
        <Field label="Desk">
          {(p) => (
            <Select value={dept} onValueChange={(v) => v && setDept(v as string)}>
              <SelectTrigger id={p.id} aria-describedby={p['aria-describedby']} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEPARTMENTS.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={pending || name.trim().length < 2}>
          {pending ? 'Reading badge…' : 'Badge in'}
        </Button>
        <p className="text-[12px] leading-snug text-text-tertiary">
          The company and its ledger are fiction. There’s no password: your name only labels this session and your printout.
        </p>
      </motion.form>
    </div>
  );
}
