import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { QueueScreen } from '@/features/queue/components/queue-screen';
import { QueueSkeleton } from '@/features/queue/components/queue-skeleton';

export const metadata: Metadata = {
  title: 'Queue · ModQueue',
};

export default function QueuePage() {
  return (
    // The height of main: the queue list scrolls inside it.
    <div className="flex h-full flex-col">
      <PageHeader title="Queue" />
      {/* The screen reads the URL (useSearchParams): the server renders the skeleton in its place. */}
      <Suspense fallback={<QueueSkeleton />}>
        <QueueScreen />
      </Suspense>
    </div>
  );
}
