import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { ModLogScreen, ModLogSkeleton } from '@/features/mod-log/mod-log-screen';

export const metadata: Metadata = {
  title: 'Mod log · ModQueue',
};

export default function ModLogPage() {
  return (
    <>
      <PageHeader title="Mod log" />
      {/* The screen reads the URL (useSearchParams): the server renders the skeleton in its place. */}
      <Suspense fallback={<ModLogSkeleton />}>
        <ModLogScreen />
      </Suspense>
    </>
  );
}
