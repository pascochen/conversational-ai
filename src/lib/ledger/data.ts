/**
 * Dalton Laserworks, Inc. — Rochester, NY. November 1998 close.
 *
 * Every figure here is fiction, generated from a fixed seed so the ledger is
 * identical on every server and every visit. A handful of problems are planted
 * on purpose, so the agent always has something real to find:
 *
 *  1. Kestrel Toner Supply invoice KT-7781 ($48,210.00) paid twice: check
 *     10422 on 11/09 and check 10467 on 11/23.
 *  2. Pacific Overland Freight sent no November invoice. The shipping log has
 *     14 outbound loads, so freight is unaccrued and the P&L line reads $0.
 *  3. Millennium Bridge Consulting (Y2K remediation) billed $86,500 against a
 *     $40,000 budget.
 *  4. Deposit on 11/18 keyed as $12,450.00; the bank credited $12,540.00.
 *     A $90 transposition, divisible by 9, the oldest tell in the book.
 *  5. Bank-only items: a $45.00 service charge and $312.18 interest.
 *  6. Timing items: a $31,880.00 deposit in transit and two outstanding checks.
 */

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export type Account = {
  code: string;
  name: string;
  type: AccountType;
  /** Balance at 11/01/98, debit positive. P&L accounts carry period activity only. */
  opening: number;
};

export type JournalLine = {
  /** The line's own id: the entry id plus a line number. */
  lineId: string;
  /** The entry id, which is what the agent cites: AP-0412, CR-1118. */
  entry: string;
  date: string;
  account: string;
  description: string;
  vendor?: string;
  /** Invoice number, check number or deposit slip. */
  ref?: string;
  debit: number;
  credit: number;
};

export type BankLine = {
  id: string;
  date: string;
  description: string;
  ref?: string;
  /** Signed: deposits positive, withdrawals negative. */
  amount: number;
};

export type ShipmentLog = {
  id: string;
  date: string;
  carrier: string;
  destination: string;
  units: number;
  weightLbs: number;
};

export const COMPANY = {
  name: 'Dalton Laserworks, Inc.',
  city: 'Rochester, NY',
  period: 'November 1998',
  periodEnd: '1998-11-30',
  bank: 'First Genesee Savings Bank',
} as const;

export const ACCOUNTS: Account[] = [
  { code: '1010', name: 'Cash, Operating (First Genesee)', type: 'asset', opening: 1_150_000 },
  { code: '1200', name: 'Accounts Receivable', type: 'asset', opening: 2_480_000 },
  { code: '1300', name: 'Inventory, Toner & Drums', type: 'asset', opening: 640_000 },
  { code: '1310', name: 'Inventory, Printer Units', type: 'asset', opening: 1_920_000 },
  { code: '1500', name: 'Equipment, Net', type: 'asset', opening: 3_400_000 },
  { code: '2000', name: 'Accounts Payable', type: 'liability', opening: -980_000 },
  { code: '2100', name: 'Accrued Liabilities', type: 'liability', opening: -210_000 },
  { code: '2150', name: 'Accrued Freight', type: 'liability', opening: 0 },
  { code: '3000', name: "Stockholders' Equity", type: 'equity', opening: 0 },
  { code: '4000', name: 'Revenue, Printers', type: 'revenue', opening: 0 },
  { code: '4100', name: 'Revenue, Toner & Supplies', type: 'revenue', opening: 0 },
  { code: '5000', name: 'Cost of Goods Sold', type: 'expense', opening: 0 },
  { code: '6100', name: 'Freight Out', type: 'expense', opening: 0 },
  { code: '6200', name: 'Salaries & Wages', type: 'expense', opening: 0 },
  { code: '6300', name: 'Consulting, Y2K Remediation', type: 'expense', opening: 0 },
  { code: '6400', name: 'Rent, Henrietta Plant', type: 'expense', opening: 0 },
  { code: '6500', name: 'Travel & Entertainment', type: 'expense', opening: 0 },
  { code: '6600', name: 'Telephone & Fax', type: 'expense', opening: 0 },
  { code: '6700', name: 'Bank Charges', type: 'expense', opening: 0 },
  { code: '7100', name: 'Interest Income', type: 'revenue', opening: 0 },
];
// Equity is the plug that makes 11/01 balance.
ACCOUNTS.find((a) => a.code === '3000')!.opening = -ACCOUNTS.reduce((s, a) => s + a.opening, 0);

/* ------------------------------------------------------------------ seed -- */

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(19981130);
const between = (lo: number, hi: number) => Math.round((lo + rand() * (hi - lo)) * 100) / 100;
const cents = (n: number) => Math.round(n * 100) / 100;
const day = (d: number) => `1998-11-${String(d).padStart(2, '0')}`;

/** Business days in November 1998 (11/26 is Thanksgiving). */
const BUSINESS_DAYS = [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17, 18, 19, 20, 23, 24, 25, 27, 30];

/* --------------------------------------------------------------- journal -- */

const lines: JournalLine[] = [];
const counters: Record<string, number> = {};

function post(
  prefix: string,
  date: string,
  description: string,
  legs: { account: string; debit?: number; credit?: number }[],
  extra: { vendor?: string; ref?: string; number?: number } = {},
) {
  const n = extra.number ?? (counters[prefix] = (counters[prefix] ?? 400) + 1 + Math.floor(rand() * 3));
  const entry = `${prefix}-${String(n).padStart(4, '0')}`;
  legs.forEach((leg, i) =>
    lines.push({
      lineId: `${entry}.${i + 1}`,
      entry,
      date,
      account: leg.account,
      description,
      vendor: extra.vendor,
      ref: extra.ref,
      debit: cents(leg.debit ?? 0),
      credit: cents(leg.credit ?? 0),
    }),
  );
  return entry;
}

const CUSTOMERS = [
  'Kodak Park Print Services',
  'Finger Lakes Office Systems',
  'Erie Canal Insurance Group',
  'Monroe County Clerk',
  'Brighton Graphics Co.',
  'Seneca Mutual Life',
  'Lakeshore Medical Billing',
  'Xavier & Pell, Attorneys',
];

// Daily sales invoices: printers and toner.
const printerSales: number[] = [];
const tonerSales: number[] = [];
for (const d of BUSINESS_DAYS) {
  const p = between(18_000, 42_000);
  const t = between(6_000, 14_000);
  printerSales.push(p);
  tonerSales.push(t);
  const cust = CUSTOMERS[Math.floor(rand() * CUSTOMERS.length)];
  post('AR', day(d), `Invoice, ${cust}`, [
    { account: '1200', debit: p + t },
    { account: '4000', credit: p },
    { account: '4100', credit: t },
  ], { ref: `INV-${8800 + d * 3}` });
}

// Weekly cost of sales relief.
const weeks = [[2, 6], [9, 13], [16, 20], [23, 30]];
weeks.forEach(([from, to]) => {
  const idx = BUSINESS_DAYS.map((d, i) => (d >= from && d <= to ? i : -1)).filter((i) => i >= 0);
  const p = idx.reduce((s, i) => s + printerSales[i], 0) * 0.61;
  const t = idx.reduce((s, i) => s + tonerSales[i], 0) * 0.38;
  post('GL', day(to), `Cost of sales, week ending 11/${to}`, [
    { account: '5000', debit: cents(p) + cents(t) },
    { account: '1310', credit: cents(p) },
    { account: '1300', credit: cents(t) },
  ]);
});

// Customer receipts. The 11/18 deposit is keyed with a transposition.
const deposits: { date: number; amount: number; keyed?: number; slip: string }[] = [
  { date: 4, amount: 142_318.55, slip: 'DS-1104' },
  { date: 10, amount: 168_904.2, slip: 'DS-1110' },
  { date: 13, amount: 96_772.0, slip: 'DS-1113' },
  { date: 18, amount: 12_540.0, keyed: 12_450.0, slip: 'DS-1118' },
  { date: 18, amount: 151_206.85, slip: 'DS-1118B' },
  { date: 24, amount: 137_640.1, slip: 'DS-1124' },
  { date: 30, amount: 31_880.0, slip: 'DS-1130' }, // in transit
];
for (const dep of deposits) {
  const booked = dep.keyed ?? dep.amount;
  post('CR', day(dep.date), `Customer remittances, slip ${dep.slip}`, [
    { account: '1010', debit: booked },
    { account: '1200', credit: booked },
  ], { ref: dep.slip, number: 1100 + dep.date * 2 + (dep.slip.endsWith('B') ? 1 : 0) });
}

// Vendor invoices (AP) and the checks that pay them.
type Bill = { date: number; vendor: string; account: string; amount: number; invoice: string; paid?: number; check?: number };
const bills: Bill[] = [
  { date: 2, vendor: 'Henrietta Industrial Realty', account: '6400', amount: 22_500, invoice: 'HIR-1198', paid: 2, check: 10405 },
  { date: 3, vendor: 'Kestrel Toner Supply', account: '1300', amount: 48_210, invoice: 'KT-7781', paid: 9, check: 10422 },
  { date: 5, vendor: 'Millennium Bridge Consulting', account: '6300', amount: 41_000, invoice: 'MBC-0311', paid: 16, check: 10441 },
  { date: 6, vendor: 'Nakamura Print Engines (USA)', account: '1310', amount: 212_640, invoice: 'NPE-55120', paid: 20, check: 10455 },
  { date: 9, vendor: 'Bell Atlantic Business', account: '6600', amount: 3_918.42, invoice: 'BA-NOV98', paid: 17, check: 10446 },
  { date: 11, vendor: 'Kestrel Toner Supply', account: '1300', amount: 31_775.5, invoice: 'KT-7804', paid: 25, check: 10471 },
  { date: 16, vendor: 'USAir / Comdex Travel Desk', account: '6500', amount: 9_840, invoice: 'CDX-98-221', paid: 23, check: 10466 },
  { date: 19, vendor: 'Millennium Bridge Consulting', account: '6300', amount: 45_500, invoice: 'MBC-0327', paid: 30, check: 10490 },
  { date: 20, vendor: 'Genesee Office Supply', account: '6500', amount: 1_212.4, invoice: 'GOS-4471', paid: 28, check: 10488 },
  { date: 23, vendor: 'Monroe Power & Light', account: '6600', amount: 4_377.15, invoice: 'MPL-1198', paid: 30, check: 10491 },
  { date: 24, vendor: 'Nakamura Print Engines (USA)', account: '1310', amount: 188_300, invoice: 'NPE-55188' },
  { date: 25, vendor: 'Kestrel Toner Supply', account: '1300', amount: 27_905.25, invoice: 'KT-7826' },
];
for (const b of bills) {
  post('AP', day(b.date), `${b.vendor}, inv ${b.invoice}`, [
    { account: b.account, debit: b.amount },
    { account: '2000', credit: b.amount },
  ], { vendor: b.vendor, ref: b.invoice });
}
const checks: { date: number; vendor: string; amount: number; check: number; invoice: string; entry: string }[] = [];
for (const b of bills.filter((b) => b.paid)) {
  const entry = post('AP', day(b.paid!), `Check ${b.check}, ${b.vendor}`, [
    { account: '2000', debit: b.amount },
    { account: '1010', credit: b.amount },
  ], { vendor: b.vendor, ref: `CHK ${b.check} / ${b.invoice}` });
  checks.push({ date: b.paid!, vendor: b.vendor, amount: b.amount, check: b.check!, invoice: b.invoice, entry });
}
// The planted duplicate: KT-7781 paid again on 11/23 from a re-keyed voucher.
const dupEntry = post('AP', day(23), 'Check 10467, Kestrel Toner Supply', [
  { account: '2000', debit: 48_210 },
  { account: '1010', credit: 48_210 },
], { vendor: 'Kestrel Toner Supply', ref: 'CHK 10467 / KT-7781' });
checks.push({ date: 23, vendor: 'Kestrel Toner Supply', amount: 48_210, check: 10467, invoice: 'KT-7781', entry: dupEntry });

// Payroll, semi-monthly.
for (const d of [13, 25]) {
  post('PR', day(d), `Payroll, period ending 11/${d}`, [
    { account: '6200', debit: 118_400 },
    { account: '1010', credit: 118_400 },
  ], { ref: `ADP-${d}` });
}
// Depreciation is booked by the fixed-asset subledger, outside this journal.

export const JOURNAL: JournalLine[] = lines.sort((a, b) => a.date.localeCompare(b.date) || a.lineId.localeCompare(b.lineId));

/* ------------------------------------------------------------------ bank -- */

const bank: BankLine[] = [];
let bankSeq = 1;
const bid = () => `BNK-${String(bankSeq++).padStart(3, '0')}`;
const OUTSTANDING = new Set([10488, 10491]);
for (const dep of deposits) {
  if (dep.slip === 'DS-1130') continue; // in transit: reaches the bank 12/01
  const lag = dep.date === 30 ? 0 : 1;
  bank.push({ id: bid(), date: day(Math.min(30, dep.date + lag)), description: `DEPOSIT ${dep.slip}`, ref: dep.slip, amount: dep.amount });
}
for (const c of checks) {
  if (OUTSTANDING.has(c.check)) continue;
  bank.push({ id: bid(), date: day(Math.min(30, c.date + 2)), description: `CHECK ${c.check}`, ref: String(c.check), amount: -c.amount });
}
for (const d of [13, 25]) bank.push({ id: bid(), date: day(d), description: 'ADP PAYROLL DEBIT', ref: `ADP-${d}`, amount: -118_400 });
bank.push({ id: bid(), date: day(30), description: 'ACCOUNT ANALYSIS SERVICE CHG', amount: -45.0 });
bank.push({ id: bid(), date: day(30), description: 'INTEREST CREDIT', amount: 312.18 });
export const BANK_STATEMENT: BankLine[] = bank.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
export const BANK_OPENING = 1_150_000;

/* ------------------------------------------------------- shipping & budget -- */

export const SHIPPING_LOG: ShipmentLog[] = Array.from({ length: 14 }, (_, i) => {
  const d = BUSINESS_DAYS[Math.min(BUSINESS_DAYS.length - 1, i + Math.floor(i / 3))];
  const dests = ['Buffalo, NY', 'Syracuse, NY', 'Erie, PA', 'Albany, NY', 'Cleveland, OH', 'Scranton, PA', 'Hartford, CT'];
  const units = 6 + Math.floor(rand() * 30);
  return {
    id: `BOL-${11000 + i * 7}`,
    date: day(d),
    carrier: 'Pacific Overland Freight',
    destination: dests[i % dests.length],
    units,
    weightLbs: units * 64 + Math.floor(rand() * 200),
  };
});

/** Freight history used to estimate the accrual. */
export const FREIGHT_HISTORY = [
  { month: 'Sep 1998', invoice: 'POF-0998', loads: 15, amount: 13_402.6 },
  { month: 'Oct 1998', invoice: 'POF-1098', loads: 13, amount: 11_871.35 },
];

/** November budget by P&L account, from the FY98 operating plan. */
export const BUDGET: Record<string, number> = {
  '4000': -560_000,
  '4100': -195_000,
  '5000': 410_000,
  '6100': 13_000,
  '6200': 236_800,
  '6300': 40_000,
  '6400': 22_500,
  '6500': 4_500,
  '6600': 8_000,
  '6700': 50,
  '7100': -300,
};

/** October actuals, for month-over-month. */
export const OCTOBER: Record<string, number> = {
  '4000': -571_204.18,
  '4100': -188_930.4,
  '5000': 419_660.02,
  '6100': 11_871.35,
  '6200': 236_800,
  '6300': 38_250,
  '6400': 22_500,
  '6500': 3_904.77,
  '6600': 8_112.09,
  '6700': 45,
  '7100': -298.4,
};

export type CloseTask = { id: string; task: string; owner: string; status: 'passed' | 'needs-review' | 'queued' | 'stale' | 'skipped'; note: string };
export const CLOSE_CHECKLIST: CloseTask[] = [
  { id: 'CL-01', task: 'Revenue cutoff', owner: 'R. Okafor (AR)', status: 'passed', note: 'Shipments through 11/30 invoiced' },
  { id: 'CL-02', task: 'Inventory count, Henrietta', owner: 'D. Weiss (Ops)', status: 'passed', note: 'Count sheets signed 11/28' },
  { id: 'CL-03', task: 'Bank reconciliation, 1010', owner: 'Unassigned', status: 'needs-review', note: 'Statement received 12/02' },
  { id: 'CL-04', task: 'AP cutoff & duplicate check', owner: 'M. Tran (AP)', status: 'needs-review', note: 'Voucher batch 47 re-keyed after outage' },
  { id: 'CL-05', task: 'Accruals: freight, utilities, bonus', owner: 'Unassigned', status: 'queued', note: '' },
  { id: 'CL-06', task: 'Depreciation', owner: 'Fixed-asset subledger', status: 'passed', note: 'Posted by FA module' },
  { id: 'CL-07', task: 'Flux review vs. budget', owner: 'Controller', status: 'queued', note: 'Due 12/04' },
  { id: 'CL-08', task: 'Intercompany (Dalton Canada)', owner: 'Treasury', status: 'skipped', note: 'No activity in November' },
  { id: 'CL-09', task: 'Y2K readiness memo to auditors', owner: 'IT / Controller', status: 'stale', note: 'Last updated 09/30' },
];

export const accountName = (code: string) => ACCOUNTS.find((a) => a.code === code)?.name ?? code;
