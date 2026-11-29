import { Skeleton } from '@/components/ui/skeleton';
import { VisuallyHidden } from '@/components/ui/visually-hidden';

// More rows than the list shows on a common screen; the frame cuts off the rest.
const ROW_COUNT = 12;

/**
 * The queue screen until it reads the URL (the Suspense fallback of the page): the first row of the
 * toolbar, the list skeleton and the empty preview frame, so nothing moves when the screen renders.
 */
export function QueueSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/*
       * The height of the first toolbar row, its select-all checkbox (from md) and its count
       * skeleton (QueueToolbar).
       */}
      <div className="flex min-h-8 items-center gap-2">
        <div className="ml-1 hidden w-10 shrink-0 justify-center md:flex">
          <Skeleton className="size-4" />
        </div>
        <Skeleton className="h-3 w-24" />
      </div>
      {/* The grid and the preview frame of QueueScreen. */}
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(22rem,2fr)_3fr]">
        <QueueListSkeleton />
        <div className="hidden min-h-0 rounded-lg border border-line bg-surface lg:block" />
      </div>
    </div>
  );
}

/** The queue while its first page loads: fixed-size rows, so nothing moves when the items arrive. */
export function QueueListSkeleton() {
  return (
    <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-surface">
      <VisuallyHidden role="status">Loading the queue</VisuallyHidden>
      {Array.from({ length: ROW_COUNT }, (_, index) => (
        // The row heights of QueueList: 88 px below md, 72 px from md.
        <div
          key={index}
          className="flex h-[88px] border-b border-l-3 border-line border-l-transparent md:h-[72px]"
        >
          {/* The checkbox area of a row, which phone does not have. */}
          <div className="hidden w-10 shrink-0 items-center justify-center md:flex">
            <Skeleton className="size-4" />
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] grid-rows-[1rem_2.5rem_1.25rem] items-center gap-x-2 self-center px-3 md:grid-rows-[1rem_2.5rem] md:pr-4 md:pl-0">
            <Skeleton className="h-3 w-40 max-w-full" />
            <Skeleton className="h-3 w-8 justify-self-end" />
            <div className="col-span-2 flex flex-col gap-2 self-start pt-1 md:col-span-1">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </div>
            <Skeleton className="col-span-2 h-5 w-32 md:col-span-1 md:self-start md:justify-self-end" />
          </div>
        </div>
      ))}
    </div>
  );
}
