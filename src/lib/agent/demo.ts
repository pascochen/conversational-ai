import { JOURNAL } from '../ledger/data';
import { runTool, type ToolContext } from '../ledger/tools';
import type { StreamEvent } from '../ledger/types';

/**
 * Runs when no ANTHROPIC_API_KEY is set: local development and previews.
 * The tools are real; only the prose is scripted from their output. It keeps
 * the terminal clickable without spending anything, and the UI says so.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const money = (n: number) => `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((res) => {
    const t = setTimeout(res, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), res()), { once: true });
  });

type Send = (e: StreamEvent) => void;

async function streamText(text: string, send: Send, signal: AbortSignal) {
  for (const chunk of text.match(/\S+\s*/g) ?? []) {
    if (signal.aborted) return;
    send({ t: 'text', d: chunk });
    await sleep(16 + Math.random() * 28, signal);
  }
}

async function call(name: string, input: Record<string, unknown>, ctx: ToolContext, send: Send, signal: AbortSignal) {
  const id = `demo_${name}_${Math.random().toString(36).slice(2, 8)}`;
  const { label, result, isError } = runTool(name, input, ctx);
  send({ t: 'tool', id, name, label });
  const started = Date.now();
  await sleep(700 + Math.random() * 900, signal);
  send({ t: 'tool_done', id, label, summary: result.summary, ms: Date.now() - started, ok: !isError, worksheet: result.worksheet, sources: result.sources });
  return result.forModel as Record<string, any>;
}

const entriesFor = (account: string, vendor: string) =>
  [...new Set(JOURNAL.filter((l) => l.account === account && l.vendor?.startsWith(vendor)).map((l) => l.entry))];

export async function runDemoTurn(message: string, ctx: ToolContext, send: Send, signal: AbortSignal) {
  const q = message.toLowerCase();
  for (const piece of ['Deciding which records answer this. ', 'Starting from the ledger, not from memory.']) {
    send({ t: 'thinking', d: piece });
    await sleep(260, signal);
  }

  if (/reconcil|bank|cash|1010/.test(q)) {
    const r = await call('reconcile_bank', {}, ctx, send, signal);
    const dup = r.duplicatePayments[0];
    const mm = r.amountMismatches[0];
    const chk = (s: string) => s.replace('CHK ', '');
    await streamText(
      `Cash reconciles at **${money(r.adjustedBank)}**, but Kestrel Toner Supply invoice ${dup.invoice} was paid twice: check ${chk(dup.payments[0].check)} on 11/09 [${dup.payments[0].entry}] and check ${chk(dup.payments[1].check)} on 11/23 [${dup.payments[1].entry}]. Both cleared the bank [${dup.payments[0].clearedBank}] [${dup.payments[1].clearedBank}], so the ${money(dup.amountEach)} overpayment doesn't show as a reconciling item.\n\n` +
        `The 11/18 deposit was keyed as ${money(mm.book)} and the bank credited ${money(mm.bankAmount)} [${mm.entry}] [${mm.bank}]. The ${money(mm.difference)} difference divides by 9, which points to a transposition.\n\n` +
        `The rest is timing: a deposit in transit [${r.depositsInTransit[0].entry}], two outstanding checks [${r.outstandingChecks[0].entry}] [${r.outstandingChecks[1].entry}], a ${money(45)} service charge [${r.bankOnlyItems[0].bankLine}] and ${money(312.18)} of interest [${r.bankOnlyItems[1].bankLine}].\n\n` +
        `Next step: ask Kestrel for a refund or a credit against KT-7826.`,
      send,
      signal,
    );
    return;
  }
  if (/accru|freight|unrecord|liabilit/.test(q)) {
    const a = await call('review_accruals', {}, ctx, send, signal);
    const pje = await call(
      'draft_journal_entry',
      {
        memo: 'Accrue November freight, Pacific Overland',
        reason: `${a.novemberLoads.length} loads shipped with no invoice, at ${money(a.averagePerLoad)} per load (Sep–Oct average)`,
        lines: [
          { account: '6100', debit: a.estimatedAccrual, credit: 0 },
          { account: '2150', debit: 0, credit: a.estimatedAccrual },
        ],
      },
      ctx,
      send,
      signal,
    );
    const last = a.novemberLoads[a.novemberLoads.length - 1];
    await streamText(
      `November freight is unrecorded. Pacific Overland Freight hauled ${a.novemberLoads.length} loads, from [${a.novemberLoads[0].id}] to [${last.id}], and no carrier invoice is posted, so 6100 reads $0.00 against a $13,000.00 budget.\n\n` +
        `At the September–October rate of ${money(a.averagePerLoad)} per load, the accrual is **${money(a.estimatedAccrual)}**. I drafted it for approval [${pje.id}]: debit 6100, credit 2150. The amount is unverified until the invoice arrives.\n\n` +
        `Next step: approve ${pje.id}, then reverse it on 12/01 when Pacific Overland bills.`,
      send,
      signal,
    );
    return;
  }
  if (/varian|flux|budget|over|plan/.test(q)) {
    const v = await call('variance_report', {}, ctx, send, signal);
    const f = (code: string) => v.lines.find((l: any) => l.account === code);
    const y2k = entriesFor('6300', 'Millennium');
    await streamText(
      `Three lines are over both 10% and $1,000. Y2K consulting is the largest: **${money(f('6300').actual)}** against a ${money(f('6300').budget)} plan, from two Millennium Bridge invoices ${y2k.map((e) => `[${e}]`).join(' ')}.\n\n` +
        `Travel is ${money(f('6500').actual)} against ${money(f('6500').budget)}, mostly the Comdex trip [${entriesFor('6500', 'USAir')[0]}]. Freight Out reads $0.00 against $13,000.00. That's a missing accrual, not a saving.\n\n` +
        `Revenue and cost of sales are within plan. Next step: review accruals to size the freight entry.`,
      send,
      signal,
    );
    return;
  }
  if (/kestrel|duplicate|twice|paid/.test(q)) {
    const s = await call('search_ledger', { vendor: 'kestrel' }, ctx, send, signal);
    const pays = s.lines.filter((l: any) => l.account === '1010' && l.ref?.includes('KT-7781'));
    await streamText(
      `Yes. Invoice KT-7781 for **$48,210.00** was paid by two checks: [${pays[0].entry}] on 11/09 and [${pays[1].entry}] on 11/23. The second voucher came from batch 47, re-keyed after the outage [CL-04].\n\n` +
        `Kestrel's other invoices, KT-7804 and KT-7826, were each posted once. Next step: ask Kestrel for a refund, or apply the overpayment to KT-7826.`,
      send,
      signal,
    );
    return;
  }
  if (/trial|tb\b|foot/.test(q)) {
    await call('trial_balance', {}, ctx, send, signal);
    await streamText(`The unadjusted trial balance foots: debits equal credits at 11/30/98. It doesn't include the freight accrual or the bank items yet. Next step: reconcile cash.`, send, signal);
    return;
  }
  const c = await call('close_status', {}, ctx, send, signal);
  const open = c.tasks.filter((t: any) => !['passed', 'skipped'].includes(t.status));
  await streamText(
    `${open.length} of ${c.tasks.length} close tasks are open. Bank reconciliation [CL-03] and the AP duplicate check [CL-04] need review, accruals [CL-05] and the flux review [CL-07] haven't started, and the Y2K memo is stale [CL-09].\n\n` +
      `I'd start with cash, since it touches both review items. Ask me to reconcile 1010.`,
    send,
    signal,
  );
}
