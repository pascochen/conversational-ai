import type { Cell, Column } from '@/lib/ledger/types';

const usd0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Accounting style: negatives in parentheses, no minus sign. */
export function money(n: number) {
  const s = usd.format(Math.abs(n));
  return n < 0 ? `(${s})` : s;
}

export function formatCell(v: Cell, col: Column): string {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v === 'number') {
    if (col.percent) return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
    if (col.integer) return v.toLocaleString('en-US');
    if (col.whole) {
      const w = usd0.format(Math.abs(Math.round(v)));
      return v < 0 ? `(${w})` : w;
    }
    if (col.numeric) return money(v);
  }
  if (col.mono && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-');
    return `${m}/${d}/${y.slice(2)}`;
  }
  return String(v);
}

export const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
