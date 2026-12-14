/**
 * Fixed-window counters. Upstash Redis when UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN are set; otherwise memory, which on Vercel counts
 * per server instance only: fine for preview, too loose for a public launch.
 */

const memory = new Map<string, { n: number; resetAt: number }>();

async function incr(key: string, windowSec: number): Promise<number> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([['INCR', key], ['EXPIRE', key, String(windowSec), 'NX']]),
      cache: 'no-store',
    });
    if (res.ok) {
      const out = (await res.json()) as { result: number }[];
      return Number(out[0]?.result ?? 0);
    }
    // Redis unreachable: fall through to memory rather than lock everyone out.
  }
  const now = Date.now();
  const cur = memory.get(key);
  if (!cur || cur.resetAt < now) {
    memory.set(key, { n: 1, resetAt: now + windowSec * 1000 });
    return 1;
  }
  cur.n += 1;
  return cur.n;
}

export const LIMITS = {
  perVisitorPerHour: Number(process.env.LIMIT_PER_VISITOR_HOUR ?? 20),
  perIpPerDay: Number(process.env.LIMIT_PER_IP_DAY ?? 60),
  globalPerDay: Number(process.env.LIMIT_GLOBAL_DAY ?? 2000),
};

export type LimitResult = { ok: true; remaining: number } | { ok: false; reason: 'rate_limited' | 'budget'; retryAfterSec: number };

export async function checkLimits(visitor: string, ip: string): Promise<LimitResult> {
  const hour = Math.floor(Date.now() / 3_600_000);
  const dayN = Math.floor(Date.now() / 86_400_000);
  const [b, i, g] = await Promise.all([
    incr(`tm:v:${visitor}:${hour}`, 3600),
    incr(`tm:ip:${ip}:${dayN}`, 86_400),
    incr(`tm:g:${dayN}`, 86_400),
  ]);
  if (g > LIMITS.globalPerDay) return { ok: false, reason: 'budget', retryAfterSec: 86_400 - (Math.floor(Date.now() / 1000) % 86_400) };
  if (b > LIMITS.perVisitorPerHour) return { ok: false, reason: 'rate_limited', retryAfterSec: 3600 - (Math.floor(Date.now() / 1000) % 3600) };
  if (i > LIMITS.perIpPerDay) return { ok: false, reason: 'rate_limited', retryAfterSec: 86_400 - (Math.floor(Date.now() / 1000) % 86_400) };
  return { ok: true, remaining: LIMITS.perVisitorPerHour - b };
}
