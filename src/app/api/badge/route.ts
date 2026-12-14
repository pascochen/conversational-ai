import { DEPARTMENTS, clearBadge, issueBadge, type Department } from '@/lib/session';


export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { name?: unknown; dept?: unknown };
  const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : '';
  if (name.length < 2 || name.length > 32 || !/^[\p{L}\p{M} .'-]+$/u.test(name)) {
    return Response.json({ error: 'Use 2 to 32 letters for the name on your badge.' }, { status: 400 });
  }
  const dept = DEPARTMENTS.includes(body.dept as Department) ? (body.dept as Department) : DEPARTMENTS[2];
  const badge = await issueBadge(name, dept);
  return Response.json({ badge });
}

export async function DELETE() {
  await clearBadge();
  return new Response(null, { status: 204 });
}
