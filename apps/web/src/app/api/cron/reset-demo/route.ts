import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { resetDemoData } from '@modqueue/api';
import { getPrisma } from '@/server/prisma';

// Prisma and node-postgres need Node.js, and every request changes the data.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// The full preset inserts about 50,000 rows in one transaction.
export const maxDuration = 60;

/**
 * Replaces all data with the `full` demo data. Vercel Cron calls it once a day, and the workflow
 * `demo-heal.yml` when the queue was emptied; both send CRON_SECRET.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  // Without a secret, refuse every request: "Bearer undefined" must not pass.
  if (!secret || !isSame(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const summary = await resetDemoData(getPrisma(), 'full', new Date());
  return Response.json(summary);
}

// `!==` stops at the first different character, so its time tells how much of a guess is right.
// The hashes have one length, which timingSafeEqual needs.
function isSame(given: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
