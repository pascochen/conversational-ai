import { Suspense } from 'react';
import { Office } from '@/components/Office';
import { readBadge } from '@/lib/session';

/**
 * The office is static and prerenders; only the badge check reads a cookie.
 * Until it resolves the monitor shows a blank screen inside the full scene.
 */
export default function Page() {
  return (
    <Suspense fallback={<Office initialBadge={undefined} />}>
      <BadgedOffice />
    </Suspense>
  );
}

async function BadgedOffice() {
  const badge = await readBadge();
  return <Office initialBadge={badge ? { name: badge.name, dept: badge.dept, empId: badge.empId } : null} />;
}
