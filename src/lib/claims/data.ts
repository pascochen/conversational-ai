/**
 * Rochester Life Insurance Co. — Rochester, NY. Personal auto and homeowners.
 * The claims desk on Monday, December 7, 1998, a week after an ice storm.
 *
 * Every name and figure is fiction, generated from a fixed seed so the claim
 * files are identical on every server and every visit. A handful of problems
 * are planted on purpose, so the assistant always has something real to find:
 *
 *  1. Auto theft nine days after the policy started, with comprehensive added
 *     three days before the loss, reported late, prior theft on the
 *     application: enough indicators for an SIU referral (not a denial).
 *  2. One tree, two claims: the home claim and the auto claim for the same
 *     household both carry the same $650.00 tree-removal invoice.
 *  3. A burst-pipe claim on a home policy cancelled for nonpayment, where the
 *     cancellation notice went out with fewer days than company rule allows,
 *     so the cancellation may not hold.
 *  4. A kitchen fire reserved at $6,000.00 at first notice; the contractor's
 *     estimate came in at $27,850.00, which is also over the adjuster's authority.
 *  5. Four claims with no contact for over 15 business days: their adjuster
 *     has been on leave since 11/16 and nobody picked up the files.
 *  6. A slide-off on a liability-only auto policy: no collision coverage.
 *  7. A sump backup during the outage on a home policy without the water
 *     backup endorsement: excluded, while the same house's ice-dam leak is covered.
 *  8. A $410.00 scrape against a $500.00 collision deductible: close without payment.
 *  9. Storm surge: new claims still unassigned.
 */

export const COMPANY = {
  name: 'Rochester Life Insurance Co.',
  short: 'Rochester Life',
  city: 'Rochester, NY',
  today: '1998-12-07',
  cat: { code: 'CAT 98-14', name: 'Ice storm, Monroe County', from: '1998-11-29', to: '1998-11-30' },
  manager: 'P. Halloran, Claims Manager',
  contactRuleDays: 15,
  cancelNoticeDays: 15,
} as const;

export type Line = 'auto' | 'home';

export type Coverage = {
  code: string;
  name: string;
  /** Per-occurrence limit in dollars; 0 when the coverage is a rate (rental). */
  limit: number;
  deductible: number;
  /** Date the coverage was added by endorsement, when not on the policy from the start. */
  added?: string;
};

export type Policy = {
  id: string;
  line: Line;
  holderId: string;
  holder: string;
  address: string;
  town: string;
  phone: string;
  effective: string;
  expires: string;
  status: 'in force' | 'cancelled';
  cancel?: { effective: string; reason: string; noticeMailed: string };
  premium: number;
  coverages: Coverage[];
  /** Auto: the insured vehicle. Home: the dwelling. */
  risk: string;
  /** What the application disclosed. */
  priorLosses: string[];
  agent: string;
};

export type Adjuster = {
  id: string;
  name: string;
  role: string;
  authority: number;
  status: 'active' | 'on leave';
  note?: string;
};

export type ClaimState = 'new' | 'open' | 'investigating' | 'ready to pay' | 'closed';

export type LineItem = { ref: string; vendor: string; description: string; amount: number };

export type ClaimNote = { date: string; by: string; text: string };

export type Claim = {
  id: string;
  policy: string;
  line: Line;
  holder: string;
  lossDate: string;
  reported: string;
  peril: string;
  /** Coverage code the loss would fall under. */
  coverage: string;
  description: string;
  location: string;
  cat: boolean;
  state: ClaimState;
  adjuster: string | null;
  reserve: number;
  paid: number;
  estimate: number | null;
  items: LineItem[];
  lastContact: string | null;
  injuries: boolean;
  policeReport: string | null;
  notes: ClaimNote[];
};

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
const rand = mulberry32(19981207);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const round = (n: number, to = 50) => Math.round(n / to) * to;
const between = (lo: number, hi: number, to = 50) => round(lo + rand() * (hi - lo), to);

/** Days as ISO dates. Months are 1998 unless the date says otherwise. */
const nov = (d: number) => `1998-11-${String(d).padStart(2, '0')}`;
const dec = (d: number) => `1998-12-${String(d).padStart(2, '0')}`;

export function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const minDate = (a: string, b: string) => (a < b ? a : b);
const maxDate = (a: string, b: string) => (a > b ? a : b);

/** 11/26 is Thanksgiving; 11/27 the office was closed too. */
const HOLIDAYS = new Set(['1998-11-26', '1998-11-27']);
export function businessDaysBetween(from: string, to: string) {
  let n = 0;
  for (let d = from; d < to; d = addDays(d, 1)) {
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6 && !HOLIDAYS.has(d)) n++;
  }
  return n;
}

/* ------------------------------------------------------------- adjusters -- */

export const ADJUSTERS: Adjuster[] = [
  { id: 'A1', name: 'D. Okafor', role: 'Senior property adjuster', authority: 50_000, status: 'active' },
  { id: 'A2', name: 'L. Brennan', role: 'Field adjuster, property', authority: 25_000, status: 'active' },
  { id: 'A3', name: 'M. Castillo', role: 'Field adjuster, auto & property', authority: 25_000, status: 'active' },
  { id: 'A4', name: 'J. Whitcomb', role: 'Field adjuster, auto', authority: 25_000, status: 'on leave', note: 'Medical leave from 11/16, back 01/04/99. Files not reassigned.' },
  { id: 'A5', name: 'R. Szymanski', role: 'Desk adjuster, auto physical damage', authority: 15_000, status: 'active' },
];
export const adjusterName = (id: string | null) => (id ? (ADJUSTERS.find((a) => a.id === id)?.name ?? id) : 'Unassigned');

/* ----------------------------------------------------- policyholders ------ */

type HolderSeed = { name: string; town: string; street: string; lines: 'auto' | 'home' | 'both' };

const HOLDERS: HolderSeed[] = [
  { name: 'Margaret Pellegrino', town: 'Greece', street: '41 Long Pond Rd', lines: 'both' },
  { name: 'Walter Kowalczyk', town: 'Irondequoit', street: '118 Titus Ave', lines: 'both' },
  { name: 'Denise Okonjo', town: 'Henrietta', street: '9 Lehigh Station Rd', lines: 'auto' },
  { name: 'Gary Lindqvist', town: 'Webster', street: '702 Holt Rd', lines: 'home' },
  { name: 'Theresa Vanderhoof', town: 'Pittsford', street: '23 Mendon Center Rd', lines: 'both' },
  { name: 'Raymond Testa', town: 'Gates', street: '1550 Buffalo Rd', lines: 'auto' },
  { name: 'Ellen Marchetti', town: 'Brighton', street: '67 Elmwood Ave', lines: 'home' },
  { name: 'Curtis Abernathy', town: 'Penfield', street: '1840 Five Mile Line Rd', lines: 'both' },
  { name: 'Joyce Fennimore', town: 'Fairport', street: '15 Liftbridge Ln', lines: 'auto' },
  { name: 'Hector Villanueva', town: 'Rochester', street: '388 Lyell Ave', lines: 'both' },
  { name: 'Patricia Dunleavy', town: 'Chili', street: '3302 Chili Ave', lines: 'home' },
  { name: 'Stanley Wojcik', town: 'Hilton', street: '57 Lake Ave', lines: 'auto' },
  { name: 'Lorraine Baptiste', town: 'Rochester', street: '214 Park Ave', lines: 'home' },
  { name: 'Kenneth Hargrove', town: 'Victor', street: '6 High St', lines: 'both' },
  { name: 'Angela Ruggiero', town: 'Spencerport', street: '90 Union St', lines: 'auto' },
  { name: 'Douglas Pfeiffer', town: 'Webster', street: '1215 Ridge Rd', lines: 'both' },
  { name: 'Mei-Ling Cho', town: 'Brighton', street: '30 Clover St', lines: 'home' },
  { name: 'Russell Eberhardt', town: 'Greece', street: '2470 Ridgeway Ave', lines: 'auto' },
  { name: 'Carol Szabo', town: 'Irondequoit', street: '77 Culver Pkwy', lines: 'home' },
  { name: 'Frank DiGiacomo', town: 'Henrietta', street: '450 Calkins Rd', lines: 'both' },
  { name: 'Brenda Holloway', town: 'Penfield', street: '19 Atlantic Ave', lines: 'auto' },
  { name: 'Thomas Nakashima', town: 'Pittsford', street: '8 Locke Dr', lines: 'home' },
  { name: 'Gloria Fitzsimmons', town: 'Rochester', street: '505 Monroe Ave', lines: 'both' },
  { name: 'Leonard Brzezinski', town: 'Gates', street: '62 Spencerport Rd', lines: 'auto' },
  { name: 'Yolanda Pierce', town: 'Chili', street: '11 Paul Rd', lines: 'home' },
  { name: 'Martin Oyelaran', town: 'Fairport', street: '140 Whitney Rd', lines: 'both' },
  { name: 'Sandra Kessler', town: 'Webster', street: '33 North Ave', lines: 'auto' },
  { name: 'Victor Albrecht', town: 'Greece', street: '1188 English Rd', lines: 'home' },
  { name: 'Diane Castellano', town: 'Brighton', street: '2900 Elmwood Ave', lines: 'both' },
  { name: 'Eugene Thibodeaux', town: 'Hilton', street: '4 East Ave', lines: 'auto' },
  { name: 'Rosemary Quinlan', town: 'Irondequoit', street: '201 Point Pleasant Rd', lines: 'home' },
  { name: 'Anthony Mazurek', town: 'Henrietta', street: '76 East River Rd', lines: 'auto' },
  { name: 'Beverly Strand', town: 'Victor', street: '15 School St', lines: 'both' },
  { name: 'Calvin Osei', town: 'Rochester', street: '930 Genesee St', lines: 'auto' },
  { name: 'Judith Lamoureux', town: 'Pittsford', street: '44 Jefferson Rd', lines: 'home' },
  { name: 'Peter Haugen', town: 'Spencerport', street: '310 Lyell Rd', lines: 'both' },
  { name: 'Norma Delacroix', town: 'Penfield', street: '58 Baird Rd', lines: 'home' },
  { name: 'Wayne Ostrowski', town: 'Gates', street: '1720 Howard Rd', lines: 'auto' },
  { name: 'Irene Valentine', town: 'Fairport', street: '25 Parce Ave', lines: 'home' },
  { name: 'Darnell Whitfield', town: 'Rochester', street: '17 Rugby Ave', lines: 'auto' },
];

const AGENTS = ['Genesee Valley Agency', 'Lakeside Insurance Brokers', 'Monroe Mutual Agency', 'Pittsford Insurance Center'];
const VEHICLES = [
  '1996 Ford Taurus GL', '1995 Chevrolet Lumina', '1997 Toyota Camry LE', '1994 Buick Century', '1998 Dodge Caravan SE',
  '1993 Honda Civic DX', '1997 Ford Explorer XLT', '1996 Saturn SL2', '1995 Jeep Cherokee Sport', '1998 Chevrolet Malibu',
  '1992 Oldsmobile Cutlass Ciera', '1997 Plymouth Voyager', '1996 Nissan Altima GXE', '1994 Ford Ranger XLT',
];
const DWELLINGS = [
  '1958 brick ranch', '1924 wood-frame colonial', '1972 split-level', '1989 vinyl-sided colonial', '1940 Cape Cod',
  '1965 raised ranch', '1910 Victorian, slate roof', '1995 two-story, attached garage',
];

const phone = () => `(716) ${between(220, 990, 1)}-${String(between(1000, 9999, 1)).padStart(4, '0')}`;

function autoCoverages(full: boolean, collDed: number, compDed: number): Coverage[] {
  const base: Coverage[] = [
    { code: 'BI', name: 'Bodily injury liability', limit: 100_000, deductible: 0 },
    { code: 'PD', name: 'Property damage liability', limit: 50_000, deductible: 0 },
    { code: 'PIP', name: 'Personal injury protection (no-fault)', limit: 50_000, deductible: 0 },
  ];
  if (!full) return base;
  return [
    ...base,
    { code: 'COLL', name: 'Collision', limit: 0, deductible: collDed },
    { code: 'COMP', name: 'Comprehensive', limit: 0, deductible: compDed },
    { code: 'RENT', name: 'Rental reimbursement, $25/day, 30 days', limit: 750, deductible: 0 },
  ];
}
function homeCoverages(dwelling: number, ded: number, waterBackup: boolean): Coverage[] {
  const c: Coverage[] = [
    { code: 'A', name: 'Dwelling', limit: dwelling, deductible: ded },
    { code: 'B', name: 'Other structures', limit: round(dwelling * 0.1, 100), deductible: ded },
    { code: 'C', name: 'Personal property', limit: round(dwelling * 0.5, 100), deductible: ded },
    { code: 'D', name: 'Loss of use', limit: round(dwelling * 0.2, 100), deductible: 0 },
    { code: 'E', name: 'Personal liability', limit: 300_000, deductible: 0 },
    { code: 'F', name: 'Medical payments to others', limit: 1_000, deductible: 0 },
  ];
  if (waterBackup) c.push({ code: 'WB', name: 'Water backup of sewer or sump (endorsement)', limit: 5_000, deductible: ded });
  return c;
}

export const POLICIES: Policy[] = [];
HOLDERS.forEach((h, i) => {
  const holderId = `H${String(i + 1).padStart(2, '0')}`;
  const ph = phone();
  const agent = pick(AGENTS);
  const startMonth = 1 + Math.floor(rand() * 11);
  const effective = `1998-${String(startMonth).padStart(2, '0')}-${String(1 + Math.floor(rand() * 27)).padStart(2, '0')}`;
  const expires = `1999-${effective.slice(5)}`;
  if (h.lines !== 'home') {
    POLICIES.push({
      id: `PA-${10201 + i * 7}`,
      line: 'auto',
      holderId,
      holder: h.name,
      address: h.street,
      town: h.town,
      phone: ph,
      effective,
      expires,
      status: 'in force',
      premium: between(640, 1480, 1),
      coverages: autoCoverages(true, pick([500, 500, 1000]), pick([250, 500])),
      risk: pick(VEHICLES),
      priorLosses: [],
      agent,
    });
  }
  if (h.lines !== 'auto') {
    POLICIES.push({
      id: `HO-${20301 + i * 7}`,
      line: 'home',
      holderId,
      holder: h.name,
      address: h.street,
      town: h.town,
      phone: ph,
      effective,
      expires,
      status: 'in force',
      premium: between(410, 1150, 1),
      coverages: homeCoverages(between(95_000, 260_000, 5_000), pick([500, 500, 1000]), rand() < 0.55),
      risk: pick(DWELLINGS),
      priorLosses: [],
      agent,
    });
  }
});

const policyOf = (holder: string, line: Line) => POLICIES.find((p) => p.holder === holder && p.line === line)!;
const cov = (p: Policy, code: string) => p.coverages.find((c) => c.code === code);

/* ----------------------------------------------- planted policy changes -- */

// 1. The theft: a brand-new auto policy, comprehensive added by endorsement 3 days before the loss.
const theftPol = policyOf('Darnell Whitfield', 'auto');
Object.assign(theftPol, {
  effective: nov(19),
  expires: '1999-05-19',
  risk: '1997 Honda Accord EX',
  premium: 1_612,
  coverages: [...autoCoverages(false, 0, 0), { code: 'COMP', name: 'Comprehensive', limit: 0, deductible: 500, added: nov(25) }],
  priorLosses: ['1996 vehicle theft, Allstate (disclosed on application)'],
});

// 3. Cancelled for nonpayment, notice mailed 11/18 for an 11/25 cancellation: 7 days, rule is 15.
const cancelPol = policyOf('Patricia Dunleavy', 'home');
Object.assign(cancelPol, {
  status: 'cancelled',
  cancel: { effective: nov(25), reason: 'Nonpayment of premium', noticeMailed: nov(18) },
  risk: '1958 brick ranch',
});

// 6. Liability-only auto: an older car, no collision or comprehensive.
const libPol = policyOf('Stanley Wojcik', 'auto');
Object.assign(libPol, { risk: '1989 Mercury Grand Marquis', coverages: autoCoverages(false, 0, 0), premium: 488 });

// 7. A home without the water-backup endorsement.
const sumpPol = policyOf('Victor Albrecht', 'home');
sumpPol.coverages = homeCoverages(165_000, 500, false);
sumpPol.risk = '1965 raised ranch';

// The tree claim's car: $250 comprehensive deductible, as the adjuster's note says.
policyOf('Margaret Pellegrino', 'auto').coverages = autoCoverages(true, 500, 250);

// 8. $500 collision deductible.
const scrapePol = policyOf('Sandra Kessler', 'auto');
scrapePol.coverages = autoCoverages(true, 500, 250);

/* ---------------------------------------------------------------- claims -- */

export const CLAIMS: Claim[] = [];
let seq = 400;
const nextId = () => `CLM-${String((seq += 1 + Math.floor(rand() * 2))).padStart(4, '0')}`;

function addClaim(c: Omit<Claim, 'id' | 'line' | 'holder' | 'items' | 'notes' | 'paid' | 'injuries' | 'policeReport'> & Partial<Pick<Claim, 'items' | 'notes' | 'paid' | 'injuries' | 'policeReport'>>) {
  const p = POLICIES.find((x) => x.id === c.policy)!;
  const claim: Claim = {
    items: [],
    notes: [],
    paid: 0,
    injuries: false,
    policeReport: null,
    ...c,
    id: nextId(),
    line: p.line,
    holder: p.holder,
  };
  CLAIMS.push(claim);
  return claim;
}

type Template = { line: Line; peril: string; coverage: string; text: string; lo: number; hi: number; cat: boolean; police?: boolean };
const TEMPLATES: Template[] = [
  { line: 'auto', peril: 'Collision, slid on ice', coverage: 'COLL', text: 'Lost traction on ice and slid into a guardrail', lo: 1_800, hi: 6_500, cat: true, police: true },
  { line: 'auto', peril: 'Collision, rear-ended', coverage: 'COLL', text: 'Struck from behind at a light on an icy road; other driver cited', lo: 1_500, hi: 5_200, cat: true, police: true },
  { line: 'auto', peril: 'Falling object', coverage: 'COMP', text: 'Ice-laden limb fell on the parked car', lo: 900, hi: 4_800, cat: true },
  { line: 'auto', peril: 'Animal strike', coverage: 'COMP', text: 'Deer strike at dusk', lo: 1_400, hi: 4_200, cat: false },
  { line: 'auto', peril: 'Glass', coverage: 'COMP', text: 'Windshield cracked by road debris', lo: 280, hi: 620, cat: false },
  { line: 'auto', peril: 'Vandalism', coverage: 'COMP', text: 'Doors keyed and mirror broken in a parking lot', lo: 700, hi: 2_100, cat: false, police: true },
  { line: 'home', peril: 'Ice dam', coverage: 'A', text: 'Ice dam at the eaves; water through the bedroom ceiling', lo: 2_200, hi: 9_800, cat: true },
  { line: 'home', peril: 'Frozen pipe', coverage: 'A', text: 'Pipe froze and burst during the outage; water in the first floor', lo: 3_500, hi: 16_000, cat: true },
  { line: 'home', peril: 'Falling tree', coverage: 'A', text: 'Tree limb came through the roof under the weight of ice', lo: 4_000, hi: 14_500, cat: true },
  { line: 'home', peril: 'Falling tree', coverage: 'B', text: 'Tree fell across the backyard fence and shed', lo: 1_200, hi: 4_600, cat: true },
  { line: 'home', peril: 'Power surge', coverage: 'C', text: 'Surge when power returned; furnace control board and TV damaged', lo: 600, hi: 2_400, cat: true },
  { line: 'home', peril: 'Theft', coverage: 'C', text: 'Burglary through a back window; jewelry and a VCR taken', lo: 1_500, hi: 6_000, cat: false, police: true },
  { line: 'home', peril: 'Fire', coverage: 'A', text: 'Dryer vent fire, laundry room and hallway smoke damage', lo: 4_500, hi: 18_000, cat: false },
  { line: 'home', peril: 'Liability', coverage: 'E', text: 'Mail carrier slipped on the front steps', lo: 2_500, hi: 9_000, cat: false },
];

/* The planted claims first, so their ids land low in the queue. */

// 5. Whitcomb's untouched files: no contact since early November.
const stale = [
  { holder: 'Raymond Testa', t: 'Collision, rear-ended', loss: nov(2), contact: nov(5) },
  { holder: 'Joyce Fennimore', t: 'Animal strike', loss: nov(3), contact: nov(6) },
  { holder: 'Russell Eberhardt', t: 'Vandalism', loss: nov(4), contact: nov(9) },
  { holder: 'Calvin Osei', t: 'Collision, slid on ice', loss: nov(5), contact: nov(10) },
];
for (const s of stale) {
  const t = TEMPLATES.find((x) => x.peril === s.t)!;
  const est = between(t.lo, t.hi);
  addClaim({
    policy: policyOf(s.holder, 'auto').id,
    lossDate: s.loss,
    reported: addDays(s.loss, 1),
    peril: t.peril,
    coverage: t.coverage,
    description: t.peril.startsWith('Collision, slid') ? 'Slid on an early-season ice patch on Route 104 into a utility pole' : t.text,
    location: `${pick(['Route 104', 'Route 31', 'Ridge Rd', 'Lake Ave', 'Jefferson Rd'])}, Monroe County`,
    cat: false,
    state: 'open',
    adjuster: 'A4',
    reserve: round(est * 1.1),
    estimate: est,
    lastContact: s.contact,
    policeReport: t.police ? `MCSO 98-${between(40000, 49999, 1)}` : null,
    notes: [
      { date: s.contact, by: 'J. Whitcomb', text: 'Spoke with insured. Estimate from body shop received. Will issue payment after photos review.' },
    ],
  });
}

// 4. The kitchen fire, under-reserved and over the adjuster's authority.
addClaim({
  policy: policyOf('Ellen Marchetti', 'home').id,
  lossDate: nov(21),
  reported: nov(21),
  peril: 'Fire',
  coverage: 'A',
  description: 'Grease fire on the stove spread to the cabinets and range hood; smoke through the first floor',
  location: '67 Elmwood Ave, Brighton',
  cat: false,
  state: 'open',
  adjuster: 'A2',
  reserve: 6_000,
  estimate: 27_850,
  lastContact: dec(2),
  items: [
    { ref: 'GR-2207', vendor: 'Genesee Restoration', description: 'Kitchen cabinets, counters, range hood: tear-out and replace', amount: 19_400 },
    { ref: 'GR-2208', vendor: 'Genesee Restoration', description: 'Smoke cleaning and sealing, first floor', amount: 5_650 },
    { ref: 'GR-2209', vendor: 'Genesee Restoration', description: 'Electrical, two kitchen circuits', amount: 2_800 },
  ],
  notes: [
    { date: nov(21), by: 'L. Brennan', text: 'FNOL by phone. Fire department responded. Initial reserve $6,000 per the fire table, pending inspection.' },
    { date: nov(24), by: 'L. Brennan', text: 'Inspected. Damage heavier than reported; cabinets a total loss. Asked insured for a contractor estimate.' },
    { date: dec(2), by: 'L. Brennan', text: 'Genesee Restoration estimate received, $27,850.00. Insured staying with her sister.' },
  ],
});

// 1. The theft.
addClaim({
  policy: theftPol.id,
  lossDate: nov(28),
  reported: dec(3),
  peril: 'Theft of vehicle',
  coverage: 'COMP',
  description: 'Insured says the car was stolen overnight from the street outside a friend’s apartment. Both keys accounted for.',
  location: 'Hudson Ave, Rochester',
  cat: false,
  state: 'investigating',
  adjuster: 'A3',
  reserve: 14_200,
  estimate: 14_200,
  lastContact: dec(4),
  policeReport: 'RPD 98-118842 (filed 12/02)',
  notes: [
    { date: dec(3), by: 'M. Castillo', text: 'FNOL by phone, five days after the loss. Insured says he was out of town until 12/02. Reports both keys in hand. Aftermarket stereo and rims, receipts not available.' },
    { date: dec(4), by: 'M. Castillo', text: 'NADA value $14,200. Lienholder Chase Auto Finance, payoff about $12,900. Vehicle not recovered.' },
  ],
});

// 2. One tree, two claims, the same tree-removal invoice on both.
const treeHome = addClaim({
  policy: policyOf('Margaret Pellegrino', 'home').id,
  lossDate: nov(30),
  reported: dec(1),
  peril: 'Falling tree',
  coverage: 'B',
  description: 'Ice-loaded maple split and came down across the detached garage roof and the car in the driveway',
  location: '41 Long Pond Rd, Greece',
  cat: true,
  state: 'open',
  adjuster: 'A2',
  reserve: 10_500,
  estimate: 9_800,
  lastContact: dec(4),
  items: [
    { ref: 'CR-0418', vendor: 'Canal Roofing', description: 'Detached garage: rafters, sheathing, shingles', amount: 9_150 },
    { ref: 'TR-5521', vendor: 'Ridge Tree Service', description: 'Tree removal from garage and driveway', amount: 650 },
  ],
  notes: [{ date: dec(4), by: 'L. Brennan', text: 'Inspected garage. Car also damaged; insured says she called it in separately.' }],
});
addClaim({
  policy: policyOf('Margaret Pellegrino', 'auto').id,
  lossDate: nov(30),
  reported: dec(1),
  peril: 'Falling object',
  coverage: 'COMP',
  description: 'Maple limb fell on the car in the driveway: roof and windshield',
  location: treeHome.location,
  cat: true,
  state: 'ready to pay',
  adjuster: 'A5',
  reserve: 4_200,
  estimate: 4_050,
  lastContact: dec(4),
  items: [
    { ref: 'LB-7710', vendor: 'Lakeside Body Works', description: 'Roof skin, headliner, windshield', amount: 3_400 },
    { ref: 'TR-5521', vendor: 'Ridge Tree Service', description: 'Tree removal from car and driveway', amount: 650 },
  ],
  notes: [{ date: dec(4), by: 'R. Szymanski', text: 'Estimate approved. Payment to Lakeside Body Works less $250 deductible, queued for 12/08.' }],
});

// 3. The cancelled home policy.
addClaim({
  policy: cancelPol.id,
  lossDate: dec(1),
  reported: dec(1),
  peril: 'Frozen pipe',
  coverage: 'A',
  description: 'Supply line in the basement froze and split when power was out for two days; water across the finished basement',
  location: '3302 Chili Ave, Chili',
  cat: true,
  state: 'new',
  adjuster: null,
  reserve: 8_000,
  estimate: 11_300,
  lastContact: dec(1),
  notes: [{ date: dec(1), by: 'Phone intake', text: 'System shows policy cancelled 11/25. Insured says she mailed the payment on 11/27. Told her an adjuster would call.' }],
});

// 6. Slide-off on a liability-only policy.
addClaim({
  policy: libPol.id,
  lossDate: nov(30),
  reported: dec(1),
  peril: 'Collision, slid on ice',
  coverage: 'COLL',
  description: 'Slid off Lake Ave into a ditch; front end and suspension damage. No other vehicle.',
  location: 'Lake Ave, Hilton',
  cat: true,
  state: 'new',
  adjuster: 'A5',
  reserve: 3_000,
  estimate: 3_650,
  lastContact: dec(2),
  policeReport: 'MCSO 98-47120',
  notes: [{ date: dec(2), by: 'R. Szymanski', text: 'Insured asking when the tow and repair will be paid.' }],
});

// 7. Sump backup and ice dam in the same house.
addClaim({
  policy: sumpPol.id,
  lossDate: nov(30),
  reported: dec(2),
  peril: 'Water backup (sump)',
  coverage: 'WB',
  description: 'Sump pump stopped when the power went out; water backed up into the basement family room',
  location: '1188 English Rd, Greece',
  cat: true,
  state: 'new',
  adjuster: 'A1',
  reserve: 5_000,
  estimate: 6_400,
  lastContact: dec(3),
  notes: [{ date: dec(3), by: 'D. Okafor', text: 'Insured also reports a ceiling stain upstairs from an ice dam. Opened a separate claim.' }],
});
addClaim({
  policy: sumpPol.id,
  lossDate: nov(30),
  reported: dec(3),
  peril: 'Ice dam',
  coverage: 'A',
  description: 'Ice dam at the eaves; water stain and wet insulation in the upstairs bedroom ceiling',
  location: '1188 English Rd, Greece',
  cat: true,
  state: 'open',
  adjuster: 'A1',
  reserve: 2_500,
  estimate: 2_150,
  lastContact: dec(3),
});

// 8. Below the deductible.
addClaim({
  policy: scrapePol.id,
  lossDate: dec(2),
  reported: dec(3),
  peril: 'Collision, parking lot',
  coverage: 'COLL',
  description: 'Backed into a light pole at Marketplace Mall; scraped rear bumper cover',
  location: 'Marketplace Mall, Henrietta',
  cat: false,
  state: 'open',
  adjuster: 'A5',
  reserve: 500,
  estimate: 410,
  lastContact: dec(4),
});

/* The rest of the book, seeded. Clean files: covered, reserved, in touch. */

const used = new Set(CLAIMS.map((c) => c.policy));
const pool = POLICIES.filter((p) => p.status === 'in force' && !used.has(p.id) && p.id !== libPol.id && p.id !== theftPol.id);
const PROPERTY_ADJ = ['A1', 'A2', 'A2', 'A3'];
const AUTO_ADJ = ['A3', 'A5', 'A5'];
let filler = 0;
while (CLAIMS.length < 60) {
  const p = pool[filler % pool.length];
  filler++;
  const t = pick(TEMPLATES.filter((x) => x.line === p.line));
  const c = cov(p, t.coverage);
  const est = between(t.lo, t.hi);
  if (!c || est <= c.deductible) continue;
  // Storm claims land 11/30 to 12/07; the others are spread over the fall.
  const lossDate = t.cat ? pick([nov(29), nov(30), nov(30), dec(1)]) : pick([nov(5), nov(11), nov(16), nov(19), nov(23), dec(1), dec(3)]);
  const reported = addDays(lossDate, Math.floor(rand() * 3) + (t.cat ? Math.floor(rand() * 4) : 0));
  const recent = reported >= dec(3);
  const state: ClaimState = recent ? pick(['new', 'new', 'open'] as const) : pick(['open', 'open', 'ready to pay', 'closed'] as const);
  const adjuster = state === 'new' && rand() < 0.55 ? null : pick(t.line === 'auto' ? AUTO_ADJ : PROPERTY_ADJ);
  const known = state !== 'new' || rand() < 0.4;
  const estimate = known ? est : null;
  const reserve = round((estimate ?? (t.lo + t.hi) / 2) * (1.05 + rand() * 0.15));
  const closed = state === 'closed';
  addClaim({
    policy: p.id,
    lossDate,
    reported: minDate(reported, COMPANY.today),
    peril: t.peril,
    coverage: t.coverage,
    description: t.text,
    location: t.line === 'home' ? `${p.address}, ${p.town}` : `${pick(['Route 104', 'Route 31', 'Ridge Rd', 'Lake Ave', 'Jefferson Rd', 'East Ave', 'Monroe Ave'])}, ${p.town}`,
    cat: t.cat && lossDate >= COMPANY.cat.from && lossDate <= dec(1),
    state,
    adjuster,
    reserve: closed ? 0 : reserve,
    paid: closed ? (estimate ?? est) - (c.deductible ?? 0) : 0,
    estimate,
    // Open files have been touched in the last week; closed ones went quiet when they closed.
    lastContact: minDate(addDays(closed ? reported : maxDate(reported, dec(1)), Math.floor(rand() * 5)), COMPANY.today),
    injuries: t.peril === 'Liability' || (t.peril.startsWith('Collision, rear') && rand() < 0.3),
    policeReport: t.police ? `${p.town === 'Rochester' ? 'RPD' : 'MCSO'} 98-${between(40000, 49999, 1)}` : null,
  });
}

CLAIMS.sort((a, b) => a.id.localeCompare(b.id));

export const policyById = (id: string) => POLICIES.find((p) => p.id === id);
export const claimById = (id: string) => CLAIMS.find((c) => c.id === id);
