import { MAX_BULK_IDS } from '@modqueue/shared';
import type { Ref } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { formatNumber } from '@/lib/format/number';
import { ActionBar } from './action-bar';

type SelectAllCheckboxProps = {
  /** The loaded items in list order. */
  ids: readonly string[];
  selectedIds: ReadonlySet<string>;
  disabled: boolean;
  /** Selects the first `MAX_BULK_IDS` loaded items, or clears the selection when they are all selected. */
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
};

/**
 * The header checkbox of the queue: checked when the first `MAX_BULK_IDS` loaded items are
 * selected, mixed for another selection. Phone has no bulk selection (backlog N4).
 */
export function SelectAllCheckbox({
  ids,
  selectedIds,
  disabled,
  onToggle,
  ref,
}: SelectAllCheckboxProps) {
  const first = ids.slice(0, MAX_BULK_IDS);
  const allSelected = first.length > 0 && first.every((id) => selectedIds.has(id));
  const checked = allSelected ? true : selectedIds.size > 0 ? 'indeterminate' : false;

  return (
    // In line with the checkboxes of the rows: the list border and the 3 px row border, then the
    // centre of a 40 px column.
    <div className="ml-1 hidden w-10 shrink-0 justify-center md:flex">
      <Checkbox
        ref={ref}
        label={
          <VisuallyHidden>Select all loaded (max {formatNumber(MAX_BULK_IDS)})</VisuallyHidden>
        }
        checked={checked}
        disabled={disabled}
        onCheckedChange={onToggle}
        className="items-center gap-0"
      />
    </div>
  );
}

/** The size of the selection; it names the limit of an action when the selection reaches it. */
export function formatSelectedCount(count: number) {
  const label = `${formatNumber(count)} selected`;
  return count >= MAX_BULK_IDS ? `${label} (max per action)` : label;
}

type BulkBarProps = {
  selectedCount: number;
  onApprove: () => void;
  onRemove: () => void;
  onBan: () => void;
  onClear: () => void;
  ref?: Ref<HTMLDivElement>;
};

/**
 * The actions for the selected items. It takes the place of the count and the filters in the
 * first toolbar row, so the list does not move. Phone has no bulk selection (backlog N4).
 */
export function BulkBar({ selectedCount, onApprove, onRemove, onBan, onClear, ref }: BulkBarProps) {
  return (
    <div
      ref={ref}
      role="group"
      aria-label="Bulk actions"
      // Part of the queue region: an action or an undo may move the focus from here.
      data-queue-region
      className="hidden min-w-0 flex-1 items-center gap-2 md:flex"
    >
      <p className="text-sm font-medium tabular-nums">{formatSelectedCount(selectedCount)}</p>
      <ActionBar placement="bulk-bar" onApprove={onApprove} onRemove={onRemove} onBan={onBan} />
      <Button variant="ghost" size="sm" className="ml-auto" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}
