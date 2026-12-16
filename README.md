# Rochester Life · Claims desk

An AI claims assistant on a 1998 claims desk. Sit down at Rochester Life, a fictional Rochester personal auto and homeowners insurer, the week after an ice storm. Take a first notice of loss with a caller on the line, check coverage, and work the storm queue with an agent that shows its work. The chat runs on a portrait CRT on the office counter, and every claim, policy and proposal id in its answers links to the record behind it.

## Run it

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY
npm run dev
```

Without `ANTHROPIC_API_KEY` the terminal runs in **demo mode**: the tools are real, the wording is scripted from their output, and the screen says "Demo answers".

## How it's built

| Piece | Where |
|---|---|
| Seeded claims book (40 insureds, 53 policies, 60 claims, 9 planted problems) | `src/lib/claims/data.ts` |
| Tools the agent can call (zod-validated): triage, queue, policy lookup, claim file, coverage check, workload, draft FNOL, propose action | `src/lib/claims/tools.ts` |
| System prompt (frozen, cacheable) | `src/lib/agent/system.ts` |
| Streaming tool loop, Claude Haiku 5.5 | `src/app/api/chat/route.ts` |
| Anonymous visitor id for limits (no sign-in) | `src/lib/visitor.ts` |
| Rate limits and daily cap | `src/lib/ratelimit.ts` |
| Office illustration | `src/components/office/` |
| CRT terminal, built from Tabular UI | `src/components/terminal/` |
| Greenbar printout | `src/components/Printout.tsx` |

The client keeps the raw API history (thinking blocks included) and sends it back each turn, so the conversation stays append-only and the server stays stateless.

## Deploy on Vercel

Set `ANTHROPIC_API_KEY`. For limits that hold across instances, add Upstash Redis from the Vercel Marketplace; without it, counts are per instance. Tune `LIMIT_GLOBAL_DAY` to the spend you'll accept.
