import { CLAIMS, POLICIES } from '../claims/data';
import { runTool, type ToolContext } from '../claims/tools';
import type { StreamEvent } from '../claims/types';

/**
 * Runs when no ANTHROPIC_API_KEY is set: local development and previews.
 * The tools are real; only the prose is scripted from their output. It keeps
 * the terminal clickable without spending anything, and the UI says so.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const money = (n: number) => `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const md = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(2, 4)}`;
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

const find = (kind: string, f: any[]) => f.filter((x) => x.kind === kind);

export async function runDemoTurn(message: string, ctx: ToolContext, send: Send, signal: AbortSignal) {
  const q = message.toLowerCase();
  for (const piece of ['Deciding which files answer this. ', 'Starting from the claim system, not from memory.']) {
    send({ t: 'thinking', d: piece });
    await sleep(260, signal);
  }

  // A named policyholder: look them up and, if a loss is described, draft the FNOL.
  const holder = POLICIES.find((p) => new RegExp(`\\b${p.holder.split(' ').pop()!.toLowerCase()}\\b`).test(q));
  if (holder && /tree|limb|fell|car|report|caller|fnol/.test(q)) {
    const f = await call('find_policy', { query: holder.holder.split(' ')[1] }, ctx, send, signal);
    const auto = f.policies.find((p: any) => p.line === 'auto');
    if (!auto) {
      await streamText(`${holder.holder} has no auto policy with us [${holder.id}], so damage to the car isn't covered here. Next step: ask whether the car is insured elsewhere.`, send, signal);
      return;
    }
    const comp = auto.coverages.find((c: any) => c.code === 'COMP');
    const d = await call(
      'draft_fnol',
      {
        policy_id: auto.id,
        caller: `${holder.holder}, named insured`,
        loss_date: '1998-12-06',
        peril: 'falling_object',
        description: 'Ice-laden limb fell on the parked car overnight; rear window broken, trunk lid dented',
        location: `${auto.address}`,
        injuries: false,
        urgent_needs: 'Rear window open to the weather; needs a tarp or glass shop today',
      },
      ctx,
      send,
      signal,
    );
    await streamText(
      `${holder.holder} has comprehensive on the ${auto.insured} [${auto.id}], with a **${money(comp?.deductible ?? 0)} deductible**, so a falling limb is covered once an adjuster sees the damage.\n\n` +
        `I drafted the first notice of loss for approval [${d.id}] with an opening reserve of ${money(d.openingReserve)} and ${d.suggestedAdjuster?.name ?? 'the manager'} to assign. Loss date and damage are from the caller, unverified until inspection.\n\n` +
        `You can tell the caller: "You're covered for this, less your ${money(comp?.deductible ?? 0)} deductible. Tape plastic over the window tonight and keep the receipt; we pay that too."`,
      send,
      signal,
    );
    return;
  }
  if (/caller|on the (phone|line)|report(ing)? a|fnol|first notice|tree.*car/.test(q)) {
    await streamText(
      `First, is everyone safe, and was anyone hurt? If anyone is, they should call 911 before anything else.\n\n` +
        `Then I need the policyholder's name or policy number, and when it happened. Ask her: "Is the car parked where the tree fell, and can it be driven?"`,
      send,
      signal,
    );
    return;
  }
  if (/clm-\d{4}|coverage|covered|cancel/.test(q)) {
    const id = q.match(/clm-\d{4}/)?.[0]?.toUpperCase() ?? find('Coverage question', (runTool('triage_scan', {}, ctx).result.forModel as any).findings)[0].claim;
    const c = await call('check_coverage', { claim_id: id }, ctx, send, signal);
    const issues = c.issues.length ? ` ${c.issues[0]}` : '';
    await streamText(
      `${c.verdict === 'In question' ? 'Coverage is in question' : c.verdict} [${id}] [${c.policy}].${issues}\n\n` +
        (c.netPayable !== null ? `On the current estimate of ${money(c.estimate)}, net payable is **${money(c.netPayable)}** after the deductible.\n\n` : '') +
        (c.siuReferralRecommended ? `${c.fraudIndicators.length} fraud indicators, which meets the SIU referral rule. Indicators aren't proof; this is a referral, not a denial.\n\n` : '') +
        `Next step: ${c.cancellationInDoubt ? 'send it to underwriting before anyone tells the insured it is denied.' : c.siuReferralRecommended ? 'refer to SIU and keep the insured updated as usual.' : 'confirm the estimate at inspection.'}`,
      send,
      signal,
    );
    return;
  }
  if (/theft|siu|fraud|suspicious|accord/.test(q)) {
    const theft = CLAIMS.find((c) => /theft of vehicle/i.test(c.peril))!;
    const c = await call('check_coverage', { claim_id: theft.id }, ctx, send, signal);
    const a = await call('propose_action', { claim_id: theft.id, action: 'refer_to_siu', reason: `${c.fraudIndicators.length} indicators on [${theft.id}]: ${c.fraudIndicators.slice(0, 3).join('; ')}` }, ctx, send, signal);
    await streamText(
      `The theft of the Honda [${theft.id}] meets the SIU referral rule with **${c.fraudIndicators.length} indicators**: ${c.fraudIndicators.slice(0, 3).join('; ').toLowerCase()}.\n\n` +
        `The policy does cover it [${c.policy}], so this is a referral, not a denial. I drafted it for approval [${a.id}].\n\n` +
        `Next step: keep the insured's normal contact schedule while SIU reviews.`,
      send,
      signal,
    );
    return;
  }
  if (/workload|adjuster|overdue|who|reassign|whitcomb|stale/.test(q)) {
    const w = await call('adjuster_workload', {}, ctx, send, signal);
    const away = w.adjusters.find((a: any) => a.status === 'on leave');
    const busiest = [...w.adjusters].filter((a: any) => a.status === 'active').sort((a: any, b: any) => b.open - a.open)[0];
    const lightest = [...w.adjusters].filter((a: any) => a.status === 'active' && /auto/i.test(a.role)).sort((a: any, b: any) => a.open - b.open)[0];
    const none = w.adjusters.find((a: any) => a.id === 'none');
    await streamText(
      `${away.name} has been on leave since 11/16 and still holds ${away.open} open files. ${away.overdue.length} have had no contact for over 15 business days: ${away.overdue.map((x: string) => `[${x}]`).join(' ')}.\n\n` +
        `${none.open} new claims have no adjuster. ${busiest.name} carries the most (${busiest.open}); ${lightest.name} has the most room on the auto side (${lightest.open}).\n\n` +
        `Next step: reassign the overdue files to ${lightest.name} and call those insureds today.`,
      send,
      signal,
    );
    return;
  }
  if (!/attention|triage|priorit|first|today|problem/.test(q) && /queue|storm|list|open claims/.test(q)) {
    const r = await call('claims_queue', { storm_only: /storm/.test(q) }, ctx, send, signal);
    await streamText(
      `${r.matched} claims are open${/storm/.test(q) ? ' from the storm' : ''}, carrying ${money(r.totalReserves)} in reserves. **${r.unassigned} have no adjuster**, all reported since 12/01.\n\n` +
        `Next step: ask me what needs attention first; the triage scan ranks them.`,
      send,
      signal,
    );
    return;
  }

  const t = await call('triage_scan', {}, ctx, send, signal);
  const f = t.findings;
  const siu = find('SIU referral', f)[0];
  const cq = find('Coverage question', f)[0];
  const dup = find('Duplicate invoice', f);
  const under = find('Under-reserved', f)[0];
  const overdue = find('Overdue contact', f);
  const unassigned = find('Unassigned', f);
  const dupPayLater = CLAIMS.find((c) => c.id === dup[1]?.claim);
  await streamText(
    `Three files need a decision today. A ${money(650)} tree-removal invoice is on both the Pellegrino home and auto claims [${dup[0].claim}] [${dup[1].claim}], and the auto side is ${dupPayLater?.state === 'ready to pay' ? 'queued to pay' : 'open'}. A frozen-pipe claim sits on a policy cancelled with 7 days' notice instead of 15 [${cq.claim}], so the cancellation may not hold. A vehicle theft meets the SIU referral rule [${siu.claim}].\n\n` +
      `The kitchen fire [${under.claim}] is reserved ${money(6000)} against a **${money(27850)}** estimate, over the adjuster's authority. ${overdue.length} files belonging to an adjuster on leave haven't had contact in over 15 business days, and ${unassigned.length} new claims have no adjuster.\n\n` +
      `Next step: hold the duplicate payment before it goes out on ${md('1998-12-08')}.`,
    send,
    signal,
  );
}
