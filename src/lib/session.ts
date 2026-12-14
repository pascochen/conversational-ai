import { cookies } from 'next/headers';

/**
 * The badge: a name and a department, signed so it can't be edited in the
 * browser. Not an account. There is no password because there is nothing to
 * protect but the rate limit, which keys on this badge and on the IP.
 */
export type Badge = { name: string; dept: Department; empId: string; iat: number };

export const DEPARTMENTS = ['Accounts payable', 'Accounts receivable', 'General ledger', 'Treasury', 'Controller'] as const;
export type Department = (typeof DEPARTMENTS)[number];

const COOKIE = 'tm_badge';
const MAX_AGE = 60 * 60 * 24 * 7;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET must be set (32+ chars) in production');
  return 'dev-only-secret-dev-only-secret-dev-only';
}

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) => Buffer.from(buf as ArrayBuffer).toString('base64url');

async function hmac(data: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export async function issueBadge(name: string, dept: Department): Promise<Badge> {
  const badge: Badge = { name, dept, empId: String(1000 + Math.floor(Math.random() * 8999)), iat: Date.now() };
  const body = b64url(enc.encode(JSON.stringify(badge)));
  const jar = await cookies();
  jar.set(COOKIE, `${body}.${await hmac(body)}`, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: MAX_AGE, path: '/' });
  return badge;
}

export async function readBadge(): Promise<Badge | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split('.');
  if (!body || !sig) return null;
  const expected = await hmac(body);
  if (expected.length !== sig.length || !crypto.subtle) return null;
  // Constant-time compare.
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const badge = JSON.parse(Buffer.from(body, 'base64url').toString()) as Badge;
    return Date.now() - badge.iat < MAX_AGE * 1000 ? badge : null;
  } catch {
    return null;
  }
}

export async function clearBadge() {
  (await cookies()).delete(COOKIE);
}
