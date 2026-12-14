import { cookies } from 'next/headers';

const COOKIE = 'tm_v';

/**
 * An anonymous visitor id, only for rate limits. No sign-in: anyone can open
 * the terminal. Clearing the cookie gets a new id, so limits also key on IP.
 */
export async function visitorId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing && /^[a-f0-9-]{36}$/.test(existing)) return existing;
  const id = crypto.randomUUID();
  jar.set(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * 30, path: '/' });
  return id;
}
