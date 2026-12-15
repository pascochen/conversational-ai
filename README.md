# Tickmark

An AI close assistant on a 1998 ledger. Sit down at Dalton Laserworks, a fictional Rochester printer maker, and close November 1998 with an agent that shows its work. The chat runs on a portrait Kasane CRT on the office counter, and every figure in its answers links to the ledger rows behind it.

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
| Seeded ledger, 6 planted problems | `src/lib/ledger/data.ts` |
| Tools the agent can call (zod-validated) | `src/lib/ledger/tools.ts` |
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
