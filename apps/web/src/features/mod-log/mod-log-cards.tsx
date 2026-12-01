import { flexRender, type Row } from '@tanstack/react-table';
import { Fragment } from 'react';
import { cn } from '@/lib/cn';
import type { ModLogAction } from './columns';

type ModLogCardsProps = {
  rows: readonly Row<ModLogAction>[];
  className?: string;
};

/** The mod log as cards, for screens below md: the cells of a row with the names of their columns. */
export function ModLogCards({ rows, className }: ModLogCardsProps) {
  return (
    <ul
      aria-label="Moderator actions, newest first"
      className={cn('flex flex-col gap-3', className)}
    >
      {rows.map((row) => (
        <li key={row.id} className="rounded-lg border border-line bg-surface p-4">
          <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            {row
              .getVisibleCells()
              .filter((cell) => cell.getValue() !== null)
              .map((cell) => {
                const { header } = cell.column.columnDef;
                return (
                  <Fragment key={cell.id}>
                    <dt className="text-fg-muted">{typeof header === 'string' && header}</dt>
                    <dd className="min-w-0 wrap-anywhere">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </dd>
                  </Fragment>
                );
              })}
          </dl>
        </li>
      ))}
    </ul>
  );
}
