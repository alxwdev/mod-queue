import { CONTENT_TYPE_LABELS, QUEUE_AGE_LABELS, REPORT_REASON_LABELS } from '@modqueue/shared';
import { X } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  CLEARED_QUEUE_FILTERS,
  type QueueSearchParams,
} from '@/features/queue/lib/queue-search-params';

type Chip = { key: string; label: string; patch: Partial<QueueSearchParams> };

function without<T>(list: readonly T[], value: T) {
  return list.filter((item) => item !== value);
}

function chipsOf(params: QueueSearchParams, communityNames: ReadonlyMap<string, string>): Chip[] {
  return [
    ...params.reasons.map((reason) => ({
      key: `reason:${reason}`,
      label: REPORT_REASON_LABELS[reason],
      patch: { reasons: without(params.reasons, reason) },
    })),
    ...params.types.map((type) => ({
      key: `type:${type}`,
      label: CONTENT_TYPE_LABELS[type],
      patch: { types: without(params.types, type) },
    })),
    ...params.communities.map((slug) => ({
      key: `community:${slug}`,
      // The slug until the communities arrive, and for a community that no longer exists.
      label: communityNames.get(slug) ?? slug,
      patch: { communities: without(params.communities, slug) },
    })),
    ...(params.age === undefined
      ? []
      : [{ key: 'age', label: QUEUE_AGE_LABELS[params.age], patch: { age: undefined } }]),
  ];
}

type FilterChipsProps = {
  params: QueueSearchParams;
  /** Community names by slug. */
  communityNames: ReadonlyMap<string, string>;
  onChange: (patch: Partial<QueueSearchParams>) => void;
  /** Moves the focus to the filter controls, when no chip is left to take it. */
  onFocusFilters: () => void;
};

/** A button for each filter that is on, which removes it, and Clear all. */
export function FilterChips({
  params,
  communityNames,
  onChange,
  onFocusFilters,
}: FilterChipsProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const chips = chipsOf(params, communityNames);
  if (chips.length === 0) return null;

  function remove(index: number) {
    // The focus moves before the change: the chips have stable keys, so the next chip (else the
    // previous one) stays in the DOM and keeps the focus, and only the removed chip goes away.
    const buttons = listRef.current?.querySelectorAll('button');
    const target = buttons?.item(index + 1) ?? buttons?.item(index - 1);
    if (target) target.focus();
    else onFocusFilters();
    onChange(chips[index]!.patch);
  }

  function clearAll() {
    onFocusFilters();
    onChange(CLEARED_QUEUE_FILTERS);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ul ref={listRef} aria-label="Active filters" className="flex flex-wrap items-center gap-2">
        {chips.map((chip, index) => (
          <li key={chip.key}>
            <Button
              size="sm"
              aria-label={`Remove filter: ${chip.label}`}
              className="gap-1.5 pr-2"
              onClick={() => remove(index)}
            >
              {chip.label}
              <X />
            </Button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" onClick={clearAll}>
        Clear all
      </Button>
    </div>
  );
}
