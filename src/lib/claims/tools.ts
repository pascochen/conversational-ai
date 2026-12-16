import type Anthropic from '@anthropic-ai/sdk';
import type { RunStatus } from 'tabular-ui';
import { z } from 'zod';
import {
  ADJUSTERS,
  CLAIMS,
  COMPANY,
  POLICIES,
  addDays,
  adjusterName,
  businessDaysBetween,
  claimById,
  policyById,
  type Claim,
  type Line,
  type Policy,
} from './data';
import type { Column, Row, SourceRow, Worksheet } from './types';

const r2 = (n: number) => Math.round(n * 100) / 100 || 0;
const sum = (xs: number[]) => r2(xs.reduce((s, x) => s + x, 0));
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const md = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(2, 4)}`;
const uniq = <T,>(xs: T[]) => [...new Set(xs)];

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
export type ToolContext = { nextProposalId: (prefix: 'FNOL' | 'ACT') => string };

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

/* ------------------------------------------------------------- the rules -- */

const SIU_THRESHOLD = 3;

/** What the policy says about one claim: in force, covered, deductible, net. */
export function evaluate(c: Claim) {
  const p = policyById(c.policy)!;
  const issues: string[] = [];
  let inForce = c.lossDate >= p.effective && c.lossDate <= p.expires;
  let cancellationInDoubt = false;
  if (p.cancel && c.lossDate >= p.cancel.effective) {
    inForce = false;
    const notice = Math.round((Date.parse(p.cancel.effective) - Date.parse(p.cancel.noticeMailed)) / 86_400_000);
    if (notice < COMPANY.cancelNoticeDays) {
      cancellationInDoubt = true;
      issues.push(
        `Policy shows cancelled ${md(p.cancel.effective)} for ${p.cancel.reason.toLowerCase()}, but the notice was mailed ${md(p.cancel.noticeMailed)}: ${notice} days, and company rule requires ${COMPANY.cancelNoticeDays}. The cancellation may not be effective; refer to underwriting before any denial.`,
      );
    } else issues.push(`Loss is after the ${md(p.cancel.effective)} cancellation.`);
  }
  const coverage = p.coverages.find((x) => x.code === c.coverage);
  if (!coverage) {
    if (c.coverage === 'WB') issues.push('No water backup endorsement on this policy; sewer and sump backup are excluded under the base form.');
    else if (c.coverage === 'COLL') issues.push('No collision coverage on this policy (liability only). Damage to the insured car is not covered.');
    else if (c.coverage === 'COMP') issues.push('No comprehensive coverage on this policy.');
    else issues.push(`Coverage ${c.coverage} is not on this policy.`);
  }
  const deductible = coverage?.deductible ?? 0;
  const limit = coverage && coverage.limit > 0 ? coverage.limit : null;
  const basis = c.estimate === null ? null : limit === null ? c.estimate : Math.min(c.estimate, limit);
  const covered = Boolean(coverage) && (inForce || cancellationInDoubt);
  const netPayable = basis === null || !covered ? null : r2(Math.max(0, basis - deductible));
  const belowDeductible = c.estimate !== null && Boolean(coverage) && c.estimate <= deductible;
  if (belowDeductible) issues.push(`Estimate ${usd(c.estimate!)} is at or under the ${usd(deductible)} deductible; nothing is payable.`);
  if (coverage?.added) issues.push(`${coverage.name} was added by endorsement on ${md(coverage.added)}, ${Math.round((Date.parse(c.lossDate) - Date.parse(coverage.added)) / 86_400_000)} days before the loss.`);
  return {
    policy: p,
    inForce,
    cancellationInDoubt,
    coverage: coverage ? { code: coverage.code, name: coverage.name, limit: limit ?? 'actual cash value', deductible } : null,
    covered,
    belowDeductible,
    netPayable,
    issues,
  };
}

/** Standard SIU red flags. Indicators are not proof; three or more means refer. */
export function fraudIndicators(c: Claim): string[] {
  const p = policyById(c.policy)!;
  const out: string[] = [];
  const daysOn = Math.round((Date.parse(c.lossDate) - Date.parse(p.effective)) / 86_400_000);
  if (daysOn >= 0 && daysOn <= 30) out.push(`Loss ${daysOn} days after the policy started (${md(p.effective)})`);
  const cov = p.coverages.find((x) => x.code === c.coverage);
  if (cov?.added && c.lossDate >= cov.added && Date.parse(c.lossDate) - Date.parse(cov.added) <= 30 * 86_400_000)
    out.push(`${cov.name} added ${md(cov.added)}, ${Math.round((Date.parse(c.lossDate) - Date.parse(cov.added)) / 86_400_000)} days before the loss`);
  const lag = Math.round((Date.parse(c.reported) - Date.parse(c.lossDate)) / 86_400_000);
  if (lag >= 3 && !c.cat) out.push(`Reported ${lag} days after the loss`);
  const prior = p.priorLosses.filter((l) => l.toLowerCase().includes(c.peril.split(' ')[0].toLowerCase()));
  if (prior.length) out.push(`Prior similar loss: ${prior[0]}`);
  if (/theft of vehicle/i.test(c.peril) && /keys accounted/i.test(c.description)) out.push('Vehicle theft with all keys accounted for');
  if (c.notes.some((n) => /receipts not available/i.test(n.text))) out.push('Aftermarket equipment claimed without receipts');
  return out;
}

const isOpen = (c: Claim) => c.state !== 'closed';
const daysSinceContact = (c: Claim) => (c.lastContact ? businessDaysBetween(c.lastContact, COMPANY.today) : Infinity);

type Finding = { claim: string; kind: string; severity: 'danger' | 'warning'; detail: string; related?: string[] };

function scan(): Finding[] {
  const out: Finding[] = [];
  const open = CLAIMS.filter(isOpen);
  for (const c of open) {
    const ev = evaluate(c);
    const flags = fraudIndicators(c);
    if (flags.length >= SIU_THRESHOLD)
      out.push({ claim: c.id, kind: 'SIU referral', severity: 'danger', detail: `${flags.length} fraud indicators: ${flags.join('; ')}. Indicators are not proof; refer, do not deny.` });
    if (ev.cancellationInDoubt) out.push({ claim: c.id, kind: 'Coverage question', severity: 'danger', detail: ev.issues[0] });
    else if (!ev.coverage) out.push({ claim: c.id, kind: 'Not covered', severity: 'danger', detail: ev.issues[0] });
    if (ev.belowDeductible) out.push({ claim: c.id, kind: 'Below deductible', severity: 'warning', detail: ev.issues.find((i) => i.includes('deductible'))! });
    if (c.estimate !== null && c.estimate - c.reserve > Math.max(1_000, c.reserve * 0.2))
      out.push({ claim: c.id, kind: 'Under-reserved', severity: 'warning', detail: `Reserve ${usd(c.reserve)}, estimate ${usd(c.estimate)}: short ${usd(c.estimate - c.reserve)}.` });
    const adj = ADJUSTERS.find((a) => a.id === c.adjuster);
    const exposure = Math.max(c.reserve, c.estimate ?? 0);
    if (adj && exposure > adj.authority)
      out.push({ claim: c.id, kind: 'Over authority', severity: 'warning', detail: `${usd(exposure)} exposure is over ${adj.name}'s ${usd(adj.authority)} authority; needs ${COMPANY.manager.split(',')[0]}.` });
    const quiet = daysSinceContact(c);
    if (quiet > COMPANY.contactRuleDays)
      out.push({ claim: c.id, kind: 'Overdue contact', severity: 'warning', detail: `No contact for ${quiet} business days (rule: ${COMPANY.contactRuleDays}). Adjuster ${adjusterName(c.adjuster)}${adj?.status === 'on leave' ? ', on leave' : ''}.` });
    if (!c.adjuster) out.push({ claim: c.id, kind: 'Unassigned', severity: 'warning', detail: `Reported ${md(c.reported)}, no adjuster.` });
  }
  // The same invoice on more than one claim.
  const byRef = new Map<string, Claim[]>();
  for (const c of open) for (const it of c.items) byRef.set(it.ref, [...(byRef.get(it.ref) ?? []), c]);
  for (const [ref, cs] of byRef) {
    if (cs.length < 2) continue;
    const it = cs[0].items.find((i) => i.ref === ref)!;
    for (const c of cs)
      out.push({
        claim: c.id,
        kind: 'Duplicate invoice',
        severity: 'danger',
        detail: `${it.vendor} invoice ${ref} (${usd(it.amount)}) appears on ${cs.map((x) => x.id).join(' and ')}. Pay it once.`,
        related: cs.map((x) => x.id).filter((x) => x !== c.id),
      });
  }
  const rank = (f: Finding) => (f.severity === 'danger' ? 0 : 1) * 10 + ['SIU referral', 'Coverage question', 'Duplicate invoice', 'Not covered', 'Over authority', 'Under-reserved', 'Overdue contact', 'Below deductible', 'Unassigned'].indexOf(f.kind);
  return out.sort((a, b) => rank(a) - rank(b) || a.claim.localeCompare(b.claim));
}

/* ---------------------------------------------------------- presentation -- */

const STATE_BADGE: Record<Claim['state'], RunStatus> = {
  new: 'queued',
  open: 'skipped',
  investigating: 'needs-review',
  'ready to pay': 'passed',
  closed: 'skipped',
};

const claimColumns: Column[] = [
  { key: 'id', label: 'Claim', mono: true },
  { key: 'holder', label: 'Insured' },
  { key: 'peril', label: 'Peril' },
  { key: 'reserve', label: 'Reserve', numeric: true, whole: true },
  { key: 'badge', label: 'Status', status: true, labelKey: 'state' },
];
const claimRow = (c: Claim): Row => ({ id: c.id, holder: c.holder, peril: c.peril, reserve: c.reserve, badge: STATE_BADGE[c.state], state: c.state });

const kv: Column[] = [
  { key: 'field', label: 'Field', width: 132 },
  { key: 'value', label: 'Value' },
];
const kvRows = (prefix: string, pairs: [string, string | number | null | undefined][]): Row[] =>
  pairs.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([field, value], i) => ({ id: `${prefix}.${i}`, field, value: typeof value === 'number' ? usd(value) : value }));

export function claimSource(c: Claim): SourceRow {
  return {
    id: c.id,
    kind: `${c.line === 'auto' ? 'Auto' : 'Homeowners'} claim`,
    title: `${c.holder}: ${c.peril}`,
    columns: kv,
    rows: kvRows(c.id, [
      ['Policy', c.policy],
      ['Loss date', md(c.lossDate)],
      ['Reported', md(c.reported)],
      ['What happened', c.description],
      ['Where', c.location],
      ['Storm', c.cat ? COMPANY.cat.code : 'No'],
      ['Status', c.state],
      ['Adjuster', adjusterName(c.adjuster)],
      ['Reserve', c.reserve],
      ['Estimate', c.estimate ?? 'Not yet'],
      ['Paid', c.paid || null],
      ['Last contact', c.lastContact ? md(c.lastContact) : null],
      ['Police report', c.policeReport],
      ...c.items.map((it): [string, string] => [`${it.vendor} ${it.ref}`, `${usd(it.amount)}, ${it.description}`]),
      ...c.notes.map((n): [string, string] => [`Note ${md(n.date)}, ${n.by}`, n.text]),
    ]),
  };
}

export function policySource(p: Policy): SourceRow {
  return {
    id: p.id,
    kind: p.line === 'auto' ? 'Personal auto policy' : 'Homeowners policy (HO-3)',
    title: `${p.holder}, ${p.town}`,
    columns: [
      { key: 'name', label: 'Coverage', codeKey: 'code' },
      { key: 'limit', label: 'Limit' },
      { key: 'deductible', label: 'Ded.', numeric: true, whole: true },
    ],
    rows: [
      ...p.coverages.map((c) => ({
        id: `${p.id}.${c.code}`,
        code: c.code,
        name: c.added ? `${c.name} (added ${md(c.added)})` : c.name,
        limit: c.limit ? usd(c.limit).replace('.00', '') : c.code === 'COLL' || c.code === 'COMP' ? 'ACV' : '',
        deductible: c.deductible || '',
      })),
      { id: `${p.id}.term`, code: '', name: `Term ${md(p.effective)} to ${md(p.expires)}, ${p.status}${p.cancel ? ` ${md(p.cancel.effective)}` : ''}`, limit: '', deductible: '' },
      { id: `${p.id}.risk`, code: '', name: p.risk, limit: '', deductible: '' },
    ],
  };
}

function policyForModel(p: Policy) {
  return {
    id: p.id,
    line: p.line,
    holder: p.holder,
    address: `${p.address}, ${p.town}, NY`,
    phone: p.phone,
    term: `${p.effective} to ${p.expires}`,
    status: p.status,
    cancellation: p.cancel,
    insured: p.risk,
    coverages: p.coverages,
    priorLosses: p.priorLosses,
    agent: p.agent,
    claims: CLAIMS.filter((c) => c.policy === p.id).map((c) => ({ id: c.id, lossDate: c.lossDate, peril: c.peril, state: c.state })),
  };
}

/* ------------------------------------------------------------------ tools -- */

const queueSchema = z
  .object({
    state: z.enum(['new', 'open', 'investigating', 'ready to pay', 'closed', 'all']).optional(),
    line: z.enum(['auto', 'home']).optional(),
    adjuster: z.string().max(40).optional(),
    storm_only: z.boolean().optional(),
    unassigned_only: z.boolean().optional(),
  })
  .strict();
const claimsQueue = tool({
  name: 'claims_queue',
  description: `The claims queue: every claim with insured, peril, status, adjuster and reserve. Defaults to claims that are not closed. Filter by status, line (auto or home), adjuster name, storm claims only (${COMPANY.cat.code}, the ${COMPANY.cat.name.toLowerCase()}), or unassigned only.`,
  schema: queueSchema,
  inputSchema: {
    type: 'object',
    properties: {
      state: { type: 'string', enum: ['new', 'open', 'investigating', 'ready to pay', 'closed', 'all'], description: 'Default: everything not closed' },
      line: { type: 'string', enum: ['auto', 'home'] },
      adjuster: { type: 'string', description: 'Adjuster name or part of it, e.g. Okafor' },
      storm_only: { type: 'boolean', description: `Only ${COMPANY.cat.code} storm claims` },
      unassigned_only: { type: 'boolean' },
    },
    additionalProperties: false,
  },
  label: (i) => {
    const bits = [i.state && i.state !== 'all' && i.state, i.line, i.adjuster, i.storm_only && 'storm', i.unassigned_only && 'unassigned'].filter(Boolean);
    return `Pulling the claims queue${bits.length ? `: ${bits.join(', ')}` : ''}`;
  },
  run: (i) => {
    const adj = i.adjuster?.toLowerCase();
    const hits = CLAIMS.filter(
      (c) =>
        (i.state === 'all' || (i.state ? c.state === i.state : isOpen(c))) &&
        (!i.line || c.line === i.line) &&
        (!adj || adjusterName(c.adjuster).toLowerCase().includes(adj)) &&
        (!i.storm_only || c.cat) &&
        (!i.unassigned_only || !c.adjuster),
    );
    const storm = hits.filter((c) => c.cat).length;
    const unassigned = hits.filter((c) => !c.adjuster && isOpen(c)).length;
    return {
      forModel: {
        asOf: COMPANY.today,
        matched: hits.length,
        totalReserves: sum(hits.map((c) => c.reserve)),
        stormClaims: storm,
        unassigned,
        claims: hits.map((c) => ({ id: c.id, policy: c.policy, holder: c.holder, line: c.line, lossDate: c.lossDate, reported: c.reported, peril: c.peril, state: c.state, adjuster: adjusterName(c.adjuster), reserve: c.reserve, estimate: c.estimate, storm: c.cat })),
      },
      summary: `${hits.length} claims, ${storm} from the storm, ${unassigned} unassigned`,
      worksheet: {
        title: `Claims queue, ${md(COMPANY.today)}`,
        columns: claimColumns,
        rows: hits.map((c) => ({ ...claimRow(c), _flag: !c.adjuster && isOpen(c) ? ('warning' as const) : undefined })),
        metrics: [
          { label: 'Claims', value: hits.length, count: true },
          { label: 'Unassigned', value: unassigned, count: true },
          { label: 'Reserves', value: sum(hits.map((c) => c.reserve)) },
        ],
      },
      sources: hits.map(claimSource),
    };
  },
});

const findPolicySchema = z.object({ query: z.string().min(2).max(80) }).strict();
const findPolicy = tool({
  name: 'find_policy',
  description:
    'Find policies by policy number (PA-10201, HO-20308), insured name or part of it, phone number, street or town. Returns each policy with its term, status, coverages, limits, deductibles, insured vehicle or dwelling, prior losses and claims. Use it first when a caller reports a loss.',
  schema: findPolicySchema,
  inputSchema: {
    type: 'object',
    properties: { query: { type: 'string', description: 'Policy number, name, phone, street or town' } },
    required: ['query'],
    additionalProperties: false,
  },
  label: (i) => `Looking up "${i.query}"`,
  run: (i) => {
    const q = i.query.toLowerCase().trim();
    const digits = q.replace(/\D/g, '');
    const hits = POLICIES.filter(
      (p) =>
        p.id.toLowerCase() === q ||
        p.holder.toLowerCase().includes(q) ||
        q.split(/\s+/).every((w) => p.holder.toLowerCase().includes(w)) ||
        `${p.address} ${p.town}`.toLowerCase().includes(q) ||
        (digits.length >= 7 && p.phone.replace(/\D/g, '').endsWith(digits.slice(-7))),
    ).slice(0, 8);
    return {
      forModel: { matched: hits.length, policies: hits.map(policyForModel) },
      summary: hits.length ? `${hits.length} polic${hits.length === 1 ? 'y' : 'ies'}: ${uniq(hits.map((h) => h.holder)).join(', ')}` : 'No policy found',
      worksheet: hits.length
        ? {
            title: hits.length === 1 ? `${hits[0].id}, ${hits[0].holder}` : `Policies matching "${i.query}"`,
            columns: [
              { key: 'id', label: 'Policy', mono: true },
              { key: 'holder', label: 'Insured' },
              { key: 'risk', label: 'Covers' },
              { key: 'badge', label: 'Status', status: true, labelKey: 'status' },
            ],
            rows: hits.map((p) => ({ id: p.id, holder: p.holder, risk: p.risk, badge: p.status === 'in force' ? 'passed' : 'failed', status: p.status })),
          }
        : undefined,
      sources: [...hits.map(policySource), ...CLAIMS.filter((c) => hits.some((h) => h.id === c.policy)).map(claimSource)],
    };
  },
});

const claimIdSchema = z.object({ claim_id: z.string().regex(/^CLM-\d{4}$/) }).strict();
const getClaim = tool({
  name: 'get_claim',
  description: 'The full claim file for one claim: loss details, status, adjuster, reserve, estimate and invoice lines, payments, police report, last contact and the adjuster notes, plus the policy it is under.',
  schema: claimIdSchema,
  inputSchema: {
    type: 'object',
    properties: { claim_id: { type: 'string', description: 'Claim number, e.g. CLM-0412' } },
    required: ['claim_id'],
    additionalProperties: false,
  },
  label: (i) => `Opening claim file ${i.claim_id}`,
  run: (i) => {
    const c = claimById(i.claim_id);
    if (!c) return { forModel: { error: `No claim ${i.claim_id}` }, summary: 'No such claim', sources: [] };
    const p = policyById(c.policy)!;
    return {
      forModel: { claim: { ...c, adjuster: adjusterName(c.adjuster), businessDaysSinceContact: daysSinceContact(c) }, policy: policyForModel(p) },
      summary: `${c.holder}, ${c.peril.toLowerCase()}, ${c.state}`,
      worksheet: { title: `${c.id}, ${c.holder}`, columns: kv, rows: claimSource(c).rows },
      sources: [claimSource(c), policySource(p)],
    };
  },
});

const checkCoverage = tool({
  name: 'check_coverage',
  description:
    'Apply the policy to one claim: was it in force on the loss date, is the peril covered, which coverage, the limit and deductible, the net payable on the current estimate, plus fraud indicators. Run it before telling anyone a loss is or is not covered.',
  schema: claimIdSchema,
  inputSchema: {
    type: 'object',
    properties: { claim_id: { type: 'string', description: 'Claim number, e.g. CLM-0412' } },
    required: ['claim_id'],
    additionalProperties: false,
  },
  label: (i) => `Checking coverage on ${i.claim_id}`,
  run: (i) => {
    const c = claimById(i.claim_id);
    if (!c) return { forModel: { error: `No claim ${i.claim_id}` }, summary: 'No such claim', sources: [] };
    const ev = evaluate(c);
    const flags = fraudIndicators(c);
    const verdict = ev.cancellationInDoubt ? 'In question' : !ev.inForce ? 'Not in force' : !ev.coverage ? 'Not covered' : ev.belowDeductible ? 'Below deductible' : 'Covered';
    const rows = kvRows(`${c.id}.cov`, [
      ['Policy', `${ev.policy.id}, ${ev.policy.status}${ev.policy.cancel ? ` ${md(ev.policy.cancel.effective)}` : ''}`],
      ['Term', `${md(ev.policy.effective)} to ${md(ev.policy.expires)}`],
      ['Loss date', md(c.lossDate)],
      ['Peril', c.peril],
      ['Coverage', ev.coverage ? `${ev.coverage.code} ${ev.coverage.name}` : 'None that applies'],
      ['Limit', ev.coverage ? (typeof ev.coverage.limit === 'number' ? ev.coverage.limit : 'Actual cash value') : null],
      ['Deductible', ev.coverage?.deductible || null],
      ['Estimate', c.estimate ?? 'Not yet'],
      ['Net payable', ev.netPayable],
      ['Verdict', verdict],
      ...ev.issues.map((x, n): [string, string] => [`Issue ${n + 1}`, x]),
      ...flags.map((x, n): [string, string] => [`Fraud indicator ${n + 1}`, x]),
    ]).map((r) => ({ ...r, _flag: String(r.field).startsWith('Issue') || String(r.field).startsWith('Fraud') ? ('warning' as const) : r.field === 'Verdict' && verdict !== 'Covered' ? ('danger' as const) : undefined }));
    return {
      forModel: {
        claim: c.id,
        policy: ev.policy.id,
        inForceOnLossDate: ev.inForce,
        cancellationInDoubt: ev.cancellationInDoubt,
        coverage: ev.coverage,
        covered: ev.covered,
        estimate: c.estimate,
        netPayable: ev.netPayable,
        verdict,
        issues: ev.issues,
        fraudIndicators: flags,
        siuReferralRecommended: flags.length >= SIU_THRESHOLD,
        rule: `Three or more indicators means refer to SIU. Indicators are not proof of fraud and are never a reason to deny on their own. Company rule: ${COMPANY.cancelNoticeDays} days' notice for a nonpayment cancellation.`,
      },
      summary: `${verdict}${ev.netPayable !== null ? `, net ${usd(ev.netPayable)}` : ''}${flags.length ? `, ${flags.length} fraud indicator${flags.length === 1 ? '' : 's'}` : ''}`,
      worksheet: { title: `Coverage check, ${c.id}`, columns: kv, rows },
      sources: [claimSource(c), policySource(ev.policy)],
    };
  },
});

const triageScan = tool({
  name: 'triage_scan',
  description:
    'Scan every open claim against the desk rules and return what needs a person: SIU fraud indicators, coverage questions, claims not covered, the same invoice on two claims, reserves short of the estimate, exposure over the adjuster’s authority, no contact for more than 15 business days, estimates under the deductible, and unassigned claims. Sorted most serious first. Start here when asked what needs attention.',
  schema: z.object({}).strict(),
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  label: () => `Scanning ${CLAIMS.filter(isOpen).length} open claims against the desk rules`,
  run: () => {
    const f = scan();
    const byKind = f.reduce<Record<string, number>>((m, x) => ((m[x.kind] = (m[x.kind] ?? 0) + 1), m), {});
    const ids = uniq(f.map((x) => x.claim));
    return {
      forModel: { asOf: COMPANY.today, openClaims: CLAIMS.filter(isOpen).length, findings: f, countsByKind: byKind },
      summary: `${f.length} findings on ${ids.length} claims`,
      worksheet: {
        title: `Triage, ${md(COMPANY.today)}, most serious first`,
        columns: [
          { key: 'claim', label: 'Claim', mono: true },
          { key: 'kind', label: 'Finding' },
          { key: 'detail', label: 'Detail' },
        ],
        rows: f.map((x, n) => ({ id: x.claim, _key: n, claim: x.claim, kind: x.kind, detail: x.detail, _flag: x.severity })).map((r, n) => ({ ...r, id: `${r.id}#${n}` })),
      },
      sources: ids.map((id) => claimSource(claimById(id)!)),
    };
  },
});

const workload = tool({
  name: 'adjuster_workload',
  description: 'Each adjuster: role, settlement authority, availability, open claims, storm claims, total reserves, and claims overdue for contact. Use it to balance assignments or find who can take a new claim.',
  schema: z.object({}).strict(),
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  label: () => 'Counting each adjuster’s open files',
  run: () => {
    const rows = [...ADJUSTERS.map((a) => ({ id: a.id, name: a.name })), { id: 'none', name: 'Unassigned' }].map(({ id, name }) => {
      const a = ADJUSTERS.find((x) => x.id === id);
      const mine = CLAIMS.filter((c) => isOpen(c) && (c.adjuster ?? 'none') === id);
      return {
        id,
        name,
        role: a?.role ?? '',
        authority: a?.authority ?? 0,
        status: a?.status ?? '',
        note: a?.note,
        open: mine.length,
        storm: mine.filter((c) => c.cat).length,
        reserves: sum(mine.map((c) => c.reserve)),
        overdue: mine.filter((c) => daysSinceContact(c) > COMPANY.contactRuleDays).map((c) => c.id),
      };
    });
    return {
      forModel: { asOf: COMPANY.today, adjusters: rows },
      summary: `${ADJUSTERS.filter((a) => a.status === 'active').length} active, ${rows.find((r) => r.id === 'none')!.open} unassigned`,
      worksheet: {
        title: 'Adjuster workload',
        columns: [
          { key: 'name', label: 'Adjuster' },
          { key: 'open', label: 'Open', numeric: true, integer: true },
          { key: 'storm', label: 'Storm', numeric: true, integer: true },
          { key: 'reserves', label: 'Reserves', numeric: true, whole: true },
          { key: 'badge', label: 'Status', status: true, labelKey: 'avail' },
        ],
        rows: rows.map((r) => ({
          id: r.id,
          name: r.name,
          open: r.open,
          storm: r.storm,
          reserves: r.reserves,
          badge: r.status === 'on leave' ? 'failed' : r.id === 'none' ? 'queued' : 'passed',
          avail: r.status === 'on leave' ? 'on leave' : r.id === 'none' ? 'waiting' : 'active',
          _flag: r.status === 'on leave' && r.open ? ('danger' as const) : r.id === 'none' && r.open ? ('warning' as const) : undefined,
        })),
      },
      sources: [],
    };
  },
});

/* ------------------------------------------------------------ proposals -- */

const PERILS = {
  collision: { line: 'auto', coverage: 'COLL', label: 'Collision', reserve: 3_500 },
  falling_object: { line: 'auto', coverage: 'COMP', label: 'Falling object', reserve: 2_500 },
  animal: { line: 'auto', coverage: 'COMP', label: 'Animal strike', reserve: 2_500 },
  glass: { line: 'auto', coverage: 'COMP', label: 'Glass', reserve: 500 },
  vehicle_theft: { line: 'auto', coverage: 'COMP', label: 'Theft of vehicle', reserve: 9_000 },
  vandalism: { line: 'auto', coverage: 'COMP', label: 'Vandalism', reserve: 1_200 },
  ice_dam: { line: 'home', coverage: 'A', label: 'Ice dam', reserve: 4_500 },
  frozen_pipe: { line: 'home', coverage: 'A', label: 'Frozen pipe', reserve: 8_000 },
  falling_tree: { line: 'home', coverage: 'A', label: 'Falling tree', reserve: 7_500 },
  power_surge: { line: 'home', coverage: 'C', label: 'Power surge', reserve: 1_500 },
  fire: { line: 'home', coverage: 'A', label: 'Fire', reserve: 6_000 },
  home_theft: { line: 'home', coverage: 'C', label: 'Theft', reserve: 3_000 },
  water_backup: { line: 'home', coverage: 'WB', label: 'Water backup (sump)', reserve: 4_000 },
  liability: { line: 'home', coverage: 'E', label: 'Liability', reserve: 5_000 },
} as const satisfies Record<string, { line: Line; coverage: string; label: string; reserve: number }>;
type PerilKey = keyof typeof PERILS;
const PERIL_KEYS = Object.keys(PERILS) as [PerilKey, ...PerilKey[]];

const fnolSchema = z
  .object({
    policy_id: z.string().regex(/^(PA|HO)-\d{5}$/),
    caller: z.string().min(2).max(80),
    loss_date: z.string().regex(/^1998-\d{2}-\d{2}$/),
    peril: z.enum(PERIL_KEYS),
    description: z.string().min(5).max(400),
    location: z.string().min(2).max(120),
    injuries: z.boolean(),
    police_report: z.string().max(60).optional(),
    callback_phone: z.string().max(30).optional(),
    urgent_needs: z.string().max(200).optional(),
  })
  .strict();
const draftFnol = tool({
  name: 'draft_fnol',
  description:
    'Draft a first notice of loss once you have the policy, who is calling, the loss date, the peril, what happened, where, and whether anyone was hurt. Runs a coverage pre-check, sets the opening reserve from the desk table and suggests the adjuster with room. It is never filed: the result is a proposal with an id like FNOL-001 that the claims manager approves, and the claim number is assigned on approval. One call per loss.',
  schema: fnolSchema,
  inputSchema: {
    type: 'object',
    properties: {
      policy_id: { type: 'string', description: 'PA-xxxxx or HO-xxxxx, from find_policy' },
      caller: { type: 'string', description: 'Who reported it and their relation to the insured' },
      loss_date: { type: 'string', description: 'YYYY-MM-DD' },
      peril: { type: 'string', enum: PERIL_KEYS },
      description: { type: 'string', description: 'What happened, in the caller’s facts, no conclusions' },
      location: { type: 'string' },
      injuries: { type: 'boolean' },
      police_report: { type: 'string', description: 'Report number if there is one' },
      callback_phone: { type: 'string' },
      urgent_needs: { type: 'string', description: 'Board-up, water extraction, tow, rental, somewhere to stay' },
    },
    required: ['policy_id', 'caller', 'loss_date', 'peril', 'description', 'location', 'injuries'],
    additionalProperties: false,
  },
  label: (i) => `Drafting first notice of loss on ${i.policy_id}`,
  run: (i, ctx) => {
    const p = policyById(i.policy_id);
    const peril = PERILS[i.peril];
    if (!p) return { forModel: { error: `No policy ${i.policy_id}. Look it up with find_policy.` }, summary: 'Rejected: no such policy', sources: [] };
    if (p.line !== peril.line) return { forModel: { error: `${i.peril} is a ${peril.line} peril but ${p.id} is a ${p.line} policy.` }, summary: 'Rejected: wrong line', sources: [] };
    if (i.loss_date > COMPANY.today) return { forModel: { error: `Loss date ${i.loss_date} is after today, ${COMPANY.today}.` }, summary: 'Rejected: future date', sources: [] };
    // Pre-check with the same rules the desk uses on filed claims.
    const probe: Claim = {
      id: 'CLM-0000', policy: p.id, line: p.line, holder: p.holder, lossDate: i.loss_date, reported: COMPANY.today, peril: peril.label, coverage: peril.coverage,
      description: i.description, location: i.location, cat: i.loss_date >= COMPANY.cat.from && i.loss_date <= addDays(COMPANY.cat.to, 1), state: 'new', adjuster: null,
      reserve: peril.reserve, paid: 0, estimate: null, items: [], lastContact: COMPANY.today, injuries: i.injuries, policeReport: i.police_report ?? null, notes: [],
    };
    const ev = evaluate(probe);
    const flags = fraudIndicators(probe);
    const fits = ADJUSTERS.filter((a) => a.status === 'active' && (p.line === 'auto' ? /auto/i.test(a.role) : /property/i.test(a.role)) && a.authority >= peril.reserve);
    const load = (id: string) => CLAIMS.filter((c) => isOpen(c) && c.adjuster === id).length;
    const adj = fits.sort((a, b) => load(a.id) - load(b.id))[0];
    const id = ctx.nextProposalId('FNOL');
    const verdict = ev.cancellationInDoubt ? 'Coverage in question: refer to underwriting' : !ev.inForce ? 'Policy not in force on the loss date' : !ev.coverage ? 'Not covered under this policy' : 'Covered, pending inspection';
    const rows = kvRows(id, [
      ['Policy', `${p.id}, ${p.holder}`],
      ['Caller', i.caller],
      ['Loss date', md(i.loss_date)],
      ['Peril', peril.label],
      ['What happened', i.description],
      ['Where', i.location],
      ['Injuries', i.injuries ? 'Yes: open a PIP or liability file too' : 'None reported'],
      ['Police report', i.police_report],
      ['Callback', i.callback_phone ?? p.phone],
      ['Urgent needs', i.urgent_needs],
      ['Storm', probe.cat ? COMPANY.cat.code : null],
      ['Coverage', ev.coverage ? `${ev.coverage.code} ${ev.coverage.name}, deductible ${usd(ev.coverage.deductible)}` : 'None that applies'],
      ['Pre-check', verdict],
      ...ev.issues.map((x, n): [string, string] => [`Issue ${n + 1}`, x]),
      ...flags.map((x, n): [string, string] => [`Indicator ${n + 1}`, x]),
      ['Opening reserve', ev.coverage ? peril.reserve : 0],
      ['Assign to', adj ? `${adj.name}, ${load(adj.id)} open files` : 'No adjuster with room: manager to assign'],
    ]);
    return {
      forModel: {
        id,
        status: `proposed, awaiting ${COMPANY.manager}`,
        coveragePrecheck: verdict,
        coverage: ev.coverage,
        issues: ev.issues,
        fraudIndicators: flags,
        openingReserve: ev.coverage ? peril.reserve : 0,
        suggestedAdjuster: adj ? { name: adj.name, openFiles: load(adj.id) } : null,
        storm: probe.cat,
      },
      summary: `${id} proposed, ${verdict.toLowerCase()}`,
      worksheet: {
        title: `${id} · ${p.holder}, ${peril.label.toLowerCase()}`,
        columns: kv,
        rows,
        proposal: {
          id,
          memo: `First notice of loss: ${p.holder}, ${peril.label.toLowerCase()} on ${md(i.loss_date)}`,
          reason: verdict,
          approver: COMPANY.manager.split(',')[0],
          note: 'Not filed. A claim number is assigned when the manager approves it.',
        },
      },
      sources: [{ id, kind: 'Draft first notice of loss', title: `${p.holder}, ${peril.label}`, columns: kv, rows }, policySource(p)],
    };
  },
});

const ACTIONS = ['change_reserve', 'refer_to_siu', 'reassign', 'close_without_payment', 'refer_to_underwriting', 'deny_coverage', 'hold_duplicate_payment'] as const;
const actionSchema = z
  .object({
    claim_id: z.string().regex(/^CLM-\d{4}$/),
    action: z.enum(ACTIONS),
    amount: z.number().nonnegative().max(1_000_000).optional(),
    to_adjuster: z.string().max(40).optional(),
    reason: z.string().min(5).max(400),
  })
  .strict();
const ACTION_LABEL: Record<(typeof ACTIONS)[number], string> = {
  change_reserve: 'Change reserve',
  refer_to_siu: 'Refer to SIU',
  reassign: 'Reassign',
  close_without_payment: 'Close without payment',
  refer_to_underwriting: 'Refer to underwriting',
  deny_coverage: 'Deny coverage',
  hold_duplicate_payment: 'Hold duplicate payment',
};
const proposeAction = tool({
  name: 'propose_action',
  description:
    'Propose one action on an existing claim for the claims manager to approve: change the reserve (amount = the new total reserve), refer to SIU, reassign (to_adjuster), close without payment, refer to underwriting, deny coverage, or hold a duplicate payment (amount = the duplicated amount). Nothing changes until it is approved; the result is a proposal with an id like ACT-001. One call per action.',
  schema: actionSchema,
  inputSchema: {
    type: 'object',
    properties: {
      claim_id: { type: 'string' },
      action: { type: 'string', enum: [...ACTIONS] },
      amount: { type: 'number', description: 'New total reserve, or the payment amount to hold' },
      to_adjuster: { type: 'string', description: 'For reassign: adjuster name' },
      reason: { type: 'string', description: 'Why, citing claim and policy ids' },
    },
    required: ['claim_id', 'action', 'reason'],
    additionalProperties: false,
  },
  label: (i) => `Drafting: ${ACTION_LABEL[i.action]} on ${i.claim_id}`,
  run: (i, ctx) => {
    const c = claimById(i.claim_id);
    if (!c) return { forModel: { error: `No claim ${i.claim_id}` }, summary: 'Rejected: no such claim', sources: [] };
    if (i.action === 'change_reserve' && i.amount === undefined) return { forModel: { error: 'change_reserve needs amount, the new total reserve.' }, summary: 'Rejected: no amount', sources: [] };
    const to = i.to_adjuster ? ADJUSTERS.find((a) => a.name.toLowerCase().includes(i.to_adjuster!.toLowerCase().replace(/^[a-z]\.\s*/, ''))) : undefined;
    if (i.action === 'reassign' && (!to || to.status !== 'active'))
      return { forModel: { error: `Reassign needs an active adjuster: ${ADJUSTERS.filter((a) => a.status === 'active').map((a) => a.name).join(', ')}` }, summary: 'Rejected: no such adjuster', sources: [] };
    if (i.action === 'deny_coverage' && fraudIndicators(c).length && evaluate(c).covered)
      return { forModel: { error: 'The policy covers this loss. Fraud indicators are a reason to refer to SIU, not to deny.' }, summary: 'Rejected: covered loss', sources: [] };
    const id = ctx.nextProposalId('ACT');
    const rows = kvRows(id, [
      ['Claim', `${c.id}, ${c.holder}`],
      ['Action', ACTION_LABEL[i.action]],
      ['Current reserve', i.action === 'change_reserve' ? c.reserve : null],
      ['New reserve', i.action === 'change_reserve' ? i.amount : null],
      ['Change', i.action === 'change_reserve' ? `${i.amount! >= c.reserve ? '+' : '−'}${usd(Math.abs(i.amount! - c.reserve))}` : null],
      ['Amount', i.action === 'hold_duplicate_payment' ? i.amount : null],
      ['From', i.action === 'reassign' ? adjusterName(c.adjuster) : null],
      ['To', to && i.action === 'reassign' ? to.name : null],
      ['Why', i.reason],
    ]);
    return {
      forModel: { id, status: `proposed, awaiting ${COMPANY.manager}`, claim: c.id, action: i.action },
      summary: `${id} proposed: ${ACTION_LABEL[i.action]}`,
      worksheet: {
        title: `${id} · ${ACTION_LABEL[i.action]}, ${c.id}`,
        columns: kv,
        rows,
        proposal: { id, memo: `${ACTION_LABEL[i.action]} on ${c.id}, ${c.holder}`, reason: i.reason, approver: COMPANY.manager.split(',')[0], note: 'Nothing changes on the claim until the manager approves it.' },
      },
      sources: [{ id, kind: 'Proposed claim action', title: `${ACTION_LABEL[i.action]}, ${c.id}`, columns: kv, rows }, claimSource(c)],
    };
  },
});

export const CLAIM_TOOLS = [triageScan, claimsQueue, findPolicy, getClaim, checkCoverage, workload, draftFnol, proposeAction] as const;

export const TOOL_DEFINITIONS = CLAIM_TOOLS.map(
  (t): Anthropic.Tool => ({ name: t.name, description: t.description, input_schema: t.inputSchema, strict: true }),
);

/** Validates the model's input against the tool's schema before anything runs. */
export function runTool(name: string, rawInput: unknown, ctx: ToolContext): { label: string; result: ToolResult; isError: boolean } {
  const def = CLAIM_TOOLS.find((t) => t.name === name) as ToolDef<z.ZodType> | undefined;
  if (!def) return { label: name, result: { forModel: { error: `No tool named ${name}` }, summary: 'Unknown tool', sources: [] }, isError: true };
  const parsed = def.schema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return { label: name, result: { forModel: { error: 'Invalid input', issues: parsed.error.issues.slice(0, 5) }, summary: 'Rejected input', sources: [] }, isError: true };
  }
  const result = def.run(parsed.data, ctx);
  return { label: def.label(parsed.data), result, isError: Boolean((result.forModel as { error?: string })?.error) };
}

export function toolLabel(name: string, rawInput: unknown) {
  const def = CLAIM_TOOLS.find((t) => t.name === name) as ToolDef<z.ZodType> | undefined;
  const parsed = def?.schema.safeParse(rawInput ?? {});
  return def && parsed?.success ? def.label(parsed.data) : name;
}
