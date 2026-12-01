import { flexRender, type Table } from '@tanstack/react-table';
import { useId } from 'react';
import { cn } from '@/lib/cn';
import type { ModLogAction } from './columns';

type ModLogTableProps = {
  table: Table<ModLogAction>;
  className?: string;
};

/** The mod log as a table, for screens from md. A narrow screen scrolls it sideways. */
export function ModLogTable({ table, className }: ModLogTableProps) {
  const captionId = useId();
  return (
    <div
      role="region"
      aria-labelledby={captionId}
      // The table has no controls: without the tab stop, the keyboard could not scroll it.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      // Relative: the hidden caption is positioned in it, not in the page.
      className={cn('relative overflow-x-auto rounded-lg border border-line bg-surface', className)}
    >
      <table className="w-full text-left text-sm">
        <caption id={captionId} className="sr-only">
          Moderator actions, newest first
        </caption>
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id} className="border-b border-line">
              {headerGroup.headers.map((header) => (
                <th key={header.id} scope="col" className="px-3 py-2 font-medium text-fg-muted">
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-line">
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-3 py-2 align-top">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
