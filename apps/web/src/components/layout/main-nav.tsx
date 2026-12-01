'use client';

import { useQuery } from '@apollo/client/react';
import { cva } from 'class-variance-authority';
import { Activity, Inbox, ListChecks, ScrollText } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Ref } from 'react';
import { Badge } from '@/components/ui/badge';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { QUEUE_PENDING_COUNT_QUERY } from '@/features/queue-health/queue-health.graphql';
import { formatNumber } from '@/lib/format/number';

const navItems = [
  { href: '/queue', label: 'Queue', icon: Inbox },
  { href: '/log', label: 'Mod log', icon: ScrollText },
  { href: '/health', label: 'Queue health', icon: Activity },
  { href: '/reasons', label: 'Removal reasons', icon: ListChecks },
] as const;

type MainNavVariant = 'shell' | 'sheet';

const listVariants = cva('flex gap-1', {
  variants: {
    variant: {
      // A horizontal bar from md, a vertical sidebar from lg.
      shell: 'flex-row items-center lg:flex-col lg:items-stretch',
      sheet: 'flex-col',
    },
  },
});

const linkVariants = cva(
  'flex items-center gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap text-fg-muted transition-colors hover:text-fg aria-[current=page]:bg-accent-subtle aria-[current=page]:text-accent',
  {
    variants: {
      variant: {
        shell: 'h-8 hover:bg-surface lg:h-9',
        sheet: 'h-11 hover:bg-canvas',
      },
    },
  },
);

// A fixed width with space for a six-digit count: the links after it do not move when the badge
// appears or its count changes.
const badgeSlotVariants = cva('ml-auto flex w-17', {
  variants: {
    variant: {
      // Next to the label in the bar, at the right edge of the sidebar.
      shell: 'justify-start lg:justify-end',
      sheet: 'justify-end',
    },
  },
});

type MainNavProps = {
  /** `shell`: the bar and the sidebar of the app shell; `sheet`: the list in the phone menu. */
  variant: MainNavVariant;
  /** Runs when a link is activated, for example to close the menu sheet. */
  onNavigate?: () => void;
  className?: string;
  ref?: Ref<HTMLElement>;
};

function isCurrent(pathname: string | null, href: string) {
  return pathname === href || Boolean(pathname?.startsWith(`${href}/`));
}

/** The number of pending reports, formatted; `undefined` while it loads and when it did not load. */
function usePendingCount() {
  const { data, previousData, error } = useQuery(QUEUE_PENDING_COUNT_QUERY, {
    // A refetch after an action must not get the answer of a request from before the action.
    context: { queryDeduplication: false },
  });
  // Not an outdated number: the error link reports the error.
  if (error) return undefined;
  // A switch of the moderator resets the cache: the old count stays until the new one is there.
  const pendingCount = (data ?? previousData)?.queueHealth.summary.pendingCount;
  return pendingCount === undefined ? undefined : formatNumber(pendingCount);
}

/** The label of the link to the queue, with the number of pending reports in a badge. */
function QueueLabel({ label, variant }: { label: string; variant: MainNavVariant }) {
  const pendingCount = usePendingCount();

  return (
    <>
      <span aria-hidden="true">{label}</span>
      {/* One text: from several parts, Chrome makes the name "Queue , 10,512 pending". */}
      <VisuallyHidden>{pendingCount ? `${label}, ${pendingCount} pending` : label}</VisuallyHidden>
      <span
        aria-hidden="true"
        data-testid="pending-count"
        className={badgeSlotVariants({ variant })}
      >
        {pendingCount && (
          // White with a border: the neutral badge has the colour of the sidebar.
          <Badge className="border border-line bg-surface tabular-nums">{pendingCount}</Badge>
        )}
      </span>
    </>
  );
}

/** The links to the four console screens; the link of the current screen has `aria-current="page"`. */
export function MainNav({ variant, onNavigate, className, ref }: MainNavProps) {
  const pathname = usePathname();

  return (
    <nav ref={ref} aria-label="Main" className={className}>
      <ul className={listVariants({ variant })}>
        {navItems.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isCurrent(pathname, href) ? 'page' : undefined}
              onClick={onNavigate}
              className={linkVariants({ variant })}
            >
              <Icon className="size-4 shrink-0" />
              {href === '/queue' ? <QueueLabel label={label} variant={variant} /> : label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
