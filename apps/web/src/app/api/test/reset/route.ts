import 'server-only';
import { resetDemoData } from '@modqueue/api';
import { getPrisma } from '@/server/prisma';

// Prisma and node-postgres need Node.js, and every request changes the data.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Replaces all data with the `e2e` preset; it exists only when E2E_TEST_ROUTES is `1`, and never
 * in the production deployment of Vercel.
 */
export async function POST(): Promise<Response> {
  // Read per request: the same build runs with the flag (E2E) and without it (production).
  // The production check guards the live demo also when the flag is set there by mistake.
  if (process.env.E2E_TEST_ROUTES !== '1' || process.env.VERCEL_ENV === 'production') {
    return new Response('Not found', { status: 404 });
  }

  const summary = await resetDemoData(getPrisma(), 'e2e', new Date());
  return Response.json(summary);
}
