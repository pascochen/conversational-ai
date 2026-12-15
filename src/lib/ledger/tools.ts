import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import {
  ACCOUNTS,
  BANK_OPENING,
  BANK_STATEMENT,
  BUDGET,
  CLOSE_CHECKLIST,
  COMPANY,
  FREIGHT_HISTORY,
  JOURNAL,
  OCTOBER,
  SHIPPING_LOG,
  accountName,
} from './data';
import type { Column, SourceRow, Worksheet } from './types';

const r2 = (n: number) => Math.round(n * 100) / 100 || 0;
const sum = (xs: number[]) => r2(xs.reduce((s, x) => s + x, 0));

/** Signed period activity (debit positive) by account. */
function activity(code: string) {
  return sum(JOURNAL.filter((l) => l.account === code).map((l) => l.debit - l.credit));
}
function ending(code: string) {
  const a = ACCOUNTS.find((x) => x.code === code)!;
  return r2(a.opening + activity(code));
}

export type ToolResult = {
  /** JSON the model reads. Ids in it are what the model cites. */
  forModel: unknown;
  /** One line for the run log once the tool finishes. */
  summary: string;
  /** Tables and figures the terminal shows under the answer. */
  worksheet?: Worksheet;
  /** Every row the answer may cite, keyed by id, for the source drawer. */
  sources: SourceRow[];
};

/** Per-conversation state the server passes in. */
export type ToolContext = { nextProposalId: () => string };

type ToolDef<S extends z.ZodType> = {
  name: string;
  description: string;
  schema: S;
  inputSchema: Anthropic.Tool.InputSchema;
  /** What the run log says while it runs. */
  label: (input: z.infer<S>) => string;
  run: (input: z.infer<S>, ctx: ToolContext) => ToolResult;
};

function tool<S extends z.ZodType>(def: ToolDef<S>) {
  return def;
}

/* ---------------------------------------------------------------- helpers -- */

const journalColumns: Column[] = [
  { key: 'entry', label: 'Entry', mono: true },
  { key: 'date', label: 'Date', mono: true },
  { key: 'account', label: 'Acct', mono: true },
  { key: 'description', label: 'Description' },
  { key: 'debit', label: 'Debit', numeric: true },
  { key: 'credit', label: 'Credit', numeric: true },
];

function journalSource(entryId: string): SourceRow {
  const legs = JOURNAL.filter((l) => l.entry === entryId);
  return {
    id: entryId,
    kind: 'Journal entry',
    title: legs[0]?.description ?? entryId,
    columns: journalColumns,
    rows: legs.map((l) => ({ id: l.lineId, entry: l.entry, date: l.date, account: l.account, description: accountName(l.account), debit: l.debit || '', credit: l.credit || '' })),
  };
}

function bankSource(id: string): SourceRow {
  const b = BANK_STATEMENT.find((x) => x.id === id)!;
  return {
    id,
    kind: `${COMPANY.bank} statement`,
    title: b.description,
    columns: [
      { key: 'id', label: 'Line', mono: true },
      { key: 'date', label: 'Date', mono: true },
      { key: 'description', label: 'Description' },
      { key: 'amount', label: 'Amount', numeric: true },
    ],
    rows: [{ id: b.id, date: b.date, description: b.description, amount: b.amount }],
  };
}

function uniq<T>(xs: T[]) {
  return [...new Set(xs)];
}

/* ------------------------------------------------------------------ tools -- */

const closeStatus = tool({
  name: 'close_status',
  description:
    'The November 1998 month-end close checklist: each task, its owner and status. Start here when asked what is left to close or where to begin.',
  schema: z.object({}).strict(),
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  label: () => 'Pulling the November close checklist',
  run: () => ({
    forModel: { period: COMPANY.period, tasks: CLOSE_CHECKLIST },
    summary: `${CLOSE_CHECKLIST.length} tasks, ${CLOSE_CHECKLIST.filter((t) => t.status !== 'passed' && t.status !== 'skipped').length} open`,
    worksheet: {
      title: 'Close checklist, November 1998',
      columns: [
        { key: 'id', label: 'ID', mono: true },
        { key: 'task', label: 'Task' },
        { key: 'owner', label: 'Owner' },
        { key: 'status', label: 'Status', status: true },
      ],
      rows: CLOSE_CHECKLIST.map((t) => ({ id: t.id, task: t.task, owner: t.owner, status: t.status })),
    },
    sources: CLOSE_CHECKLIST.map((t) => ({
      id: t.id,
      kind: 'Close task',
      title: t.task,
      columns: [
        { key: 'id', label: 'ID', mono: true },
        { key: 'owner', label: 'Owner' },
        { key: 'status', label: 'Status', status: true },
        { key: 'note', label: 'Note' },
      ],
      rows: [{ id: t.id, owner: t.owner, status: t.status, note: t.note || '—' }],
    })),
  }),
});

const trialBalance = tool({
  name: 'trial_balance',
  description:
    'Unadjusted trial balance at 11/30/98: opening balance, November activity and ending balance for every account (debit positive, credit negative). Also reports whether debits equal credits.',
  schema: z.object({}).strict(),
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  label: () => 'Footing the trial balance, 20 accounts',
  run: () => {
    const rows = ACCOUNTS.map((a) => ({ id: a.code, code: a.code, name: a.name, opening: a.opening, activity: activity(a.code), ending: ending(a.code) }));
    const net = sum(rows.map((r) => r.ending));
    return {
      forModel: { asOf: COMPANY.periodEnd, accounts: rows, debitsEqualCredits: Math.abs(net) < 0.005 },
      summary: `Foots to ${net === 0 ? '$0.00' : net.toFixed(2)}: debits equal credits`,
      worksheet: {
        title: 'Trial balance, unadjusted, 11/30/98',
        columns: [
          { key: 'code', label: 'Acct', mono: true },
          { key: 'name', label: 'Account' },
          { key: 'activity', label: 'Nov activity', numeric: true },
          { key: 'ending', label: 'Ending', numeric: true },
        ],
        rows,
      },
      sources: [],
    };
  },
});

const searchLedgerSchema = z
  .object({
    account: z.string().regex(/^\d{4}$/).optional(),
    vendor: z.string().max(80).optional(),
    text: z.string().max(80).optional(),
    min_amount: z.number().nonnegative().optional(),
    limit: z.number().int().min(1).max(40).optional(),
  })
  .strict();
const searchLedger = tool({
  name: 'search_ledger',
  description:
    'Search November 1998 general-ledger lines. Filter by 4-digit account code, vendor name (partial match), free text across description and reference (invoice numbers like KT-7781, check numbers), and minimum amount. Returns journal lines with their entry ids.',
  schema: searchLedgerSchema,
  inputSchema: {
    type: 'object',
    properties: {
      account: { type: 'string', description: 'Four-digit account code, e.g. 1010' },
      vendor: { type: 'string', description: 'Vendor name or part of it' },
      text: { type: 'string', description: 'Text to find in description or reference' },
      min_amount: { type: 'number', description: 'Only lines whose debit or credit is at least this' },
      limit: { type: 'integer', description: 'Max lines, 1-40. Default 25.' },
    },
    additionalProperties: false,
  },
  label: (i) => {
    const bits = [i.account && `acct ${i.account}`, i.vendor, i.text && `"${i.text}"`, i.min_amount && `≥ $${i.min_amount.toLocaleString()}`].filter(Boolean);
    return `Searching the ledger${bits.length ? `: ${bits.join(', ')}` : ''}`;
  },
  run: (i) => {
    const q = (s?: string) => s?.toLowerCase().trim();
    const vendor = q(i.vendor);
    const text = q(i.text);
    const hits = JOURNAL.filter(
      (l) =>
        (!i.account || l.account === i.account) &&
        (!vendor || l.vendor?.toLowerCase().includes(vendor) || l.description.toLowerCase().includes(vendor)) &&
        (!text || `${l.description} ${l.ref ?? ''} ${l.entry}`.toLowerCase().includes(text)) &&
        (!i.min_amount || Math.max(l.debit, l.credit) >= i.min_amount),
    );
    const shown = hits.slice(0, i.limit ?? 25);
    return {
      forModel: {
        matched: hits.length,
        shown: shown.length,
        lines: shown.map((l) => ({ entry: l.entry, date: l.date, account: l.account, description: l.description, ref: l.ref, debit: l.debit, credit: l.credit })),
      },
      summary: `${hits.length} line${hits.length === 1 ? '' : 's'} matched`,
      worksheet: shown.length
        ? {
            title: `Ledger search, ${hits.length} matched`,
            columns: [
              { key: 'entry', label: 'Entry', mono: true },
              { key: 'date', label: 'Date', mono: true },
              { key: 'account', label: 'Acct', mono: true },
              { key: 'description', label: 'Description' },
              { key: 'ref', label: 'Ref', mono: true },
              { key: 'debit', label: 'Debit', numeric: true },
              { key: 'credit', label: 'Credit', numeric: true },
            ],
            rows: shown.map((l) => ({ id: l.entry, entry: l.entry, date: l.date, account: l.account, description: l.description, ref: l.ref ?? '', debit: l.debit || '', credit: l.credit || '' })),
          }
        : undefined,
      sources: uniq(shown.map((l) => l.entry)).map(journalSource),
    };
  },
});

const reconcileBank = tool({
  name: 'reconcile_bank',
  description: `Reconcile GL account 1010 (Cash, Operating) to the ${COMPANY.bank} November statement. Matches by check number, deposit slip and payroll reference, then returns outstanding checks, deposits in transit, bank-only items, amount mismatches, duplicate payments of one invoice, and both adjusted balances.`,
  schema: z.object({}).strict(),
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  label: () => `Reconciling 1010 Cash to the ${COMPANY.bank} statement`,
  run: () => {
    const gl = JOURNAL.filter((l) => l.account === '1010');
    const keyOf = (ref?: string) => {
      if (!ref) return undefined;
      const chk = ref.match(/^CHK (\d+)/);
      return chk ? chk[1] : ref;
    };
    const usedBank = new Set<string>();
    const matched: { gl: string; bank: string }[] = [];
    const mismatched: { entry: string; bank: string; ref: string; book: number; bankAmount: number; difference: number; divisibleBy9: boolean }[] = [];
    const glOnly: typeof gl = [];
    for (const l of gl) {
      const signed = r2(l.debit - l.credit);
      const b = BANK_STATEMENT.find((x) => !usedBank.has(x.id) && x.ref === keyOf(l.ref));
      if (!b) {
        glOnly.push(l);
        continue;
      }
      usedBank.add(b.id);
      if (Math.abs(b.amount - signed) < 0.005) matched.push({ gl: l.entry, bank: b.id });
      else {
        const diff = r2(b.amount - signed);
        mismatched.push({ entry: l.entry, bank: b.id, ref: l.ref ?? '', book: signed, bankAmount: b.amount, difference: diff, divisibleBy9: Math.round(Math.abs(diff) * 100) % 900 === 0 });
      }
    }
    const bankOnly = BANK_STATEMENT.filter((b) => !usedBank.has(b.id));
    const depositsInTransit = glOnly.filter((l) => l.debit > 0);
    const outstandingChecks = glOnly.filter((l) => l.credit > 0);

    // Same invoice paid by more than one check.
    const byInvoice = new Map<string, typeof gl>();
    for (const l of gl.filter((l) => l.credit > 0 && l.ref?.includes(' / '))) {
      const inv = l.ref!.split(' / ')[1];
      byInvoice.set(inv, [...(byInvoice.get(inv) ?? []), l]);
    }
    const duplicates = [...byInvoice.entries()]
      .filter(([, ls]) => ls.length > 1)
      .map(([invoice, ls]) => ({
        invoice,
        vendor: ls[0].vendor,
        amountEach: ls[0].credit,
        payments: ls.map((l) => ({ entry: l.entry, date: l.date, check: l.ref!.split(' / ')[0], clearedBank: BANK_STATEMENT.find((b) => b.ref === keyOf(l.ref))?.id ?? null })),
      }));

    const bookEnding = ending('1010');
    const bankEnding = r2(BANK_OPENING + sum(BANK_STATEMENT.map((b) => b.amount)));
    const adjustedBank = r2(bankEnding + sum(depositsInTransit.map((l) => l.debit)) - sum(outstandingChecks.map((l) => l.credit)));
    const adjustedBook = r2(bookEnding + sum(bankOnly.map((b) => b.amount)) + sum(mismatched.map((m) => m.difference)));

    const exceptions = depositsInTransit.length + outstandingChecks.length + bankOnly.length + mismatched.length + duplicates.length;

    const rows: Worksheet['rows'] = [
      { id: 'bank-end', item: `Balance per bank, 11/30`, ref: '', amount: bankEnding },
      ...depositsInTransit.map((l) => ({ id: l.entry, item: 'Add: deposit in transit', ref: l.ref ?? '', amount: l.debit })),
      ...outstandingChecks.map((l) => ({ id: l.entry, item: `Less: outstanding, ${l.vendor ?? ''}`, ref: l.ref?.split(' / ')[0] ?? '', amount: -l.credit })),
      { id: 'adj-bank', item: 'Adjusted bank balance', ref: '', amount: adjustedBank, _emphasis: true },
      { id: 'book-end', item: 'Balance per books, 11/30', ref: '', amount: bookEnding },
      ...bankOnly.map((b) => ({ id: b.id, item: `${b.amount > 0 ? 'Add' : 'Less'}: ${b.description.toLowerCase()}`, ref: b.id, amount: b.amount })),
      ...mismatched.map((m) => ({ id: m.entry, item: `Add: ${m.ref} keyed ${m.book.toLocaleString('en-US', { minimumFractionDigits: 2 })}, bank ${m.bankAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, ref: m.entry, amount: m.difference, _flag: 'warning' as const })),
      { id: 'adj-book', item: 'Adjusted book balance', ref: '', amount: adjustedBook, _emphasis: true },
      ...duplicates.flatMap((d) => d.payments.map((p) => ({ id: p.entry, item: `Duplicate: ${d.vendor} ${d.invoice}`, ref: p.check, amount: -d.amountEach, _flag: 'danger' as const }))),
    ];

    return {
      forModel: {
        bookEnding,
        bankEnding,
        matchedCount: matched.length,
        depositsInTransit: depositsInTransit.map((l) => ({ entry: l.entry, date: l.date, ref: l.ref, amount: l.debit })),
        outstandingChecks: outstandingChecks.map((l) => ({ entry: l.entry, date: l.date, ref: l.ref, vendor: l.vendor, amount: l.credit })),
        bankOnlyItems: bankOnly.map((b) => ({ bankLine: b.id, date: b.date, description: b.description, amount: b.amount })),
        amountMismatches: mismatched,
        duplicatePayments: duplicates,
        adjustedBank,
        adjustedBook,
        reconciles: Math.abs(adjustedBank - adjustedBook) < 0.005,
        note: 'Duplicate payments that cleared the bank do not create a reconciling difference; they overstate expense/inventory or leave a vendor debit balance in AP.',
      },
      summary: `${matched.length} matched, ${exceptions} exceptions, ${Math.abs(adjustedBank - adjustedBook) < 0.005 ? 'reconciles' : 'does not reconcile'}`,
      worksheet: {
        title: `Bank reconciliation, 1010 to ${COMPANY.bank}, 11/30/98`,
        columns: [
          { key: 'item', label: 'Item' },
          { key: 'ref', label: 'Ref', mono: true },
          { key: 'amount', label: 'Amount', numeric: true },
        ],
        rows,
        metrics: [
          { label: 'Adjusted bank', value: adjustedBank },
          { label: 'Adjusted book', value: adjustedBook },
          { label: 'Unreconciled', value: r2(adjustedBank - adjustedBook) },
        ],
      },
      sources: [
        ...uniq([...matched.map((m) => m.gl), ...glOnly.map((l) => l.entry), ...mismatched.map((m) => m.entry), ...duplicates.flatMap((d) => d.payments.map((p) => p.entry))]).map(journalSource),
        ...BANK_STATEMENT.map((b) => bankSource(b.id)),
      ],
    };
  },
});

const varianceSchema = z.object({ threshold_pct: z.number().min(1).max(100).optional(), materiality_usd: z.number().min(0).max(1_000_000).optional() }).strict();
const varianceReport = tool({
  name: 'variance_report',
  description:
    'November 1998 P&L actual vs. budget and vs. October, per account, with the variance in dollars and percent. Flags lines whose budget variance exceeds both the percent threshold (default 10%) and the dollar materiality floor (default $1,000). Revenue is shown as positive numbers.',
  schema: varianceSchema,
  inputSchema: {
    type: 'object',
    properties: {
      threshold_pct: { type: 'number', description: 'Flag variances above this percent. Default 10.' },
      materiality_usd: { type: 'number', description: 'Ignore variances smaller than this many dollars. Default 1000.' },
    },
    additionalProperties: false,
  },
  label: (i) => `Running flux review, threshold ${i.threshold_pct ?? 10}%`,
  run: (i) => {
    const th = i.threshold_pct ?? 10;
    const floor = i.materiality_usd ?? 1000;
    const lines = Object.keys(BUDGET).map((code) => {
      const sign = ACCOUNTS.find((a) => a.code === code)!.type === 'revenue' ? -1 : 1;
      const actual = r2(activity(code) * sign);
      const budget = r2(BUDGET[code] * sign);
      const october = r2(OCTOBER[code] * sign);
      const variance = r2(actual - budget);
      const pct = budget === 0 ? null : r2((variance / Math.abs(budget)) * 100);
      return { id: code, account: code, name: accountName(code), actual, budget, october, variance, variancePct: pct, flagged: pct !== null && Math.abs(pct) > th && Math.abs(variance) >= floor };
    });
    const flagged = lines.filter((l) => l.flagged);
    return {
      forModel: { period: COMPANY.period, thresholdPct: th, materialityUsd: floor, lines },
      summary: `${flagged.length} of ${lines.length} lines over ${th}%`,
      worksheet: {
        title: `Flux review, November 1998 vs. plan (±${th}%)`,
        columns: [
          { key: 'name', label: 'Account', codeKey: 'account' },
          { key: 'actual', label: 'Actual', numeric: true, whole: true },
          { key: 'budget', label: 'Budget', numeric: true, whole: true },
          { key: 'variance', label: 'Var $', numeric: true, whole: true },
          { key: 'variancePct', label: 'Var %', numeric: true, percent: true },
        ],
        rows: lines.map((l) => ({ ...l, variancePct: l.variancePct ?? '', _flag: l.flagged ? ('warning' as const) : undefined })),
      },
      sources: flagged.flatMap((l) => {
        const entries = uniq(JOURNAL.filter((j) => j.account === l.account).map((j) => j.entry));
        return entries.map(journalSource);
      }),
    };
  },
});

const reviewAccruals = tool({
  name: 'review_accruals',
  description:
    'Search for unrecorded liabilities at 11/30/98: compares the November shipping log (bills of lading) against carrier invoices posted to the ledger, and returns prior-month freight history to estimate an accrual.',
  schema: z.object({}).strict(),
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  label: () => 'Matching 14 bills of lading to carrier invoices',
  run: () => {
    const invoiced = JOURNAL.filter((l) => l.account === '6100');
    const perLoad = r2(sum(FREIGHT_HISTORY.map((h) => h.amount)) / sum(FREIGHT_HISTORY.map((h) => h.loads)));
    const estimate = r2(perLoad * SHIPPING_LOG.length);
    return {
      forModel: {
        carrier: 'Pacific Overland Freight',
        novemberLoads: SHIPPING_LOG,
        novemberFreightInvoicesPosted: invoiced.length,
        history: FREIGHT_HISTORY,
        averagePerLoad: perLoad,
        estimatedAccrual: estimate,
        accountsToUse: { expense: '6100 Freight Out', liability: '2150 Accrued Freight' },
      },
      summary: `${SHIPPING_LOG.length} loads shipped, ${invoiced.length} invoiced`,
      worksheet: {
        title: 'Pacific Overland Freight, November loads without an invoice',
        columns: [
          { key: 'id', label: 'B/L', mono: true },
          { key: 'date', label: 'Date', mono: true },
          { key: 'destination', label: 'Destination' },
          { key: 'units', label: 'Units', numeric: true, integer: true },
          { key: 'weightLbs', label: 'Lbs', numeric: true, integer: true },
        ],
        rows: SHIPPING_LOG.map((s) => ({ ...s, _flag: 'warning' as const })),
        metrics: [
          { label: 'Avg per load, Sep–Oct', value: perLoad },
          { label: 'Estimated accrual', value: estimate },
        ],
      },
      sources: SHIPPING_LOG.map((s) => ({
        id: s.id,
        kind: 'Bill of lading',
        title: `${s.carrier} to ${s.destination}`,
        columns: [
          { key: 'id', label: 'B/L', mono: true },
          { key: 'date', label: 'Date', mono: true },
          { key: 'units', label: 'Units', numeric: true, integer: true },
          { key: 'weightLbs', label: 'Lbs', numeric: true, integer: true },
        ],
        rows: [{ id: s.id, date: s.date, units: s.units, weightLbs: s.weightLbs }],
      })),
    };
  },
});

const draftSchema = z
  .object({
    memo: z.string().min(3).max(140),
    reason: z.string().min(3).max(400),
    lines: z
      .array(
        z
          .object({
            account: z.string().regex(/^\d{4}$/),
            debit: z.number().nonnegative(),
            credit: z.number().nonnegative(),
          })
          .strict(),
      )
      .min(2)
      .max(8),
  })
  .strict();
const draftJournalEntry = tool({
  name: 'draft_journal_entry',
  description:
    'Draft an adjusting journal entry for the controller to approve. It is never posted: the result is a proposal with an id like PJE-003. Debits must equal credits; accounts must exist in the chart of accounts. Use one call per entry.',
  schema: draftSchema,
  inputSchema: {
    type: 'object',
    properties: {
      memo: { type: 'string', description: 'Entry description as it would print on the journal, under 140 characters' },
      reason: { type: 'string', description: 'Why, citing the evidence ids' },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            account: { type: 'string', description: 'Four-digit account code' },
            debit: { type: 'number' },
            credit: { type: 'number' },
          },
          required: ['account', 'debit', 'credit'],
          additionalProperties: false,
        },
      },
    },
    required: ['memo', 'reason', 'lines'],
    additionalProperties: false,
  },
  label: (i) => `Drafting entry: ${i.memo}`,
  run: (i, ctx) => {
    const unknown = i.lines.filter((l) => !ACCOUNTS.some((a) => a.code === l.account));
    const dr = sum(i.lines.map((l) => l.debit));
    const cr = sum(i.lines.map((l) => l.credit));
    if (unknown.length || Math.abs(dr - cr) > 0.005) {
      return {
        forModel: { error: unknown.length ? `Unknown account(s): ${unknown.map((u) => u.account).join(', ')}` : `Out of balance: debits ${dr} vs credits ${cr}` },
        summary: 'Rejected: does not balance',
        sources: [],
      };
    }
    const id = ctx.nextProposalId();
    const columns: Column[] = [
      { key: 'account', label: 'Acct', mono: true },
      { key: 'name', label: 'Account' },
      { key: 'debit', label: 'Debit', numeric: true },
      { key: 'credit', label: 'Credit', numeric: true },
    ];
    const rows = i.lines.map((l, n) => ({ id: `${id}.${n + 1}`, account: l.account, name: accountName(l.account), debit: l.debit || '', credit: l.credit || '' }));
    return {
      forModel: { id, status: 'proposed, awaiting controller approval', memo: i.memo, debits: dr, credits: cr },
      summary: `${id} proposed, $${dr.toLocaleString('en-US', { minimumFractionDigits: 2 })} balanced`,
      worksheet: { title: `${id} · ${i.memo}`, columns, rows, proposal: { id, memo: i.memo, reason: i.reason, total: dr } },
      sources: [{ id, kind: 'Proposed journal entry', title: i.memo, columns, rows }],
    };
  },
});

export const LEDGER_TOOLS = [closeStatus, trialBalance, searchLedger, reconcileBank, varianceReport, reviewAccruals, draftJournalEntry] as const;

export const TOOL_DEFINITIONS = LEDGER_TOOLS.map(
  (t): Anthropic.Tool => ({ name: t.name, description: t.description, input_schema: t.inputSchema, strict: true }),
);

/** Validates the model's input against the tool's schema before anything runs. */
export function runTool(name: string, rawInput: unknown, ctx: ToolContext): { label: string; result: ToolResult; isError: boolean } {
  const def = LEDGER_TOOLS.find((t) => t.name === name) as ToolDef<z.ZodType> | undefined;
  if (!def) return { label: name, result: { forModel: { error: `No tool named ${name}` }, summary: 'Unknown tool', sources: [] }, isError: true };
  const parsed = def.schema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return { label: name, result: { forModel: { error: 'Invalid input', issues: parsed.error.issues.slice(0, 5) }, summary: 'Rejected input', sources: [] }, isError: true };
  }
  return { label: def.label(parsed.data), result: def.run(parsed.data, ctx), isError: false };
}

export function toolLabel(name: string, rawInput: unknown) {
  const def = LEDGER_TOOLS.find((t) => t.name === name) as ToolDef<z.ZodType> | undefined;
  const parsed = def?.schema.safeParse(rawInput ?? {});
  return def && parsed?.success ? def.label(parsed.data) : name;
}
