import { MOD_ACTION_TYPE_LABELS, MOD_ACTION_TYPES } from '@modqueue/shared';
import { ChevronDown } from 'lucide-react';
import { type Ref, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value';
import {
  MOD_LOG_MAX_DATE,
  MOD_LOG_MIN_DATE,
  MOD_LOG_SEARCH_MAX_LENGTH,
  type ModLogSearchParams,
  toValidDate,
} from './mod-log-search-params';

// A control writes the URL after this pause: not for each letter of a search, each part of a date
// or each option that the arrow keys pass in the select.
const WRITE_DELAY_MS = 300;

type DraftOptions = {
  param: keyof ModLogSearchParams;
  /** The value in the rendered URL; '' without one. */
  value: string;
  /** Turns the text of the control into the value of the search param. */
  normalize: (text: string) => string;
  onWrite: (value: string) => void;
};

/**
 * The text of a control whose value goes to the URL after a pause. The text also follows the URL
 * when something else changes it: Back, Clear filters or a link.
 */
function useSearchParamDraft({ param, value, normalize, onWrite }: DraftOptions) {
  const [draft, setDraft] = useState(value);
  const settledDraft = useDebouncedValue(draft, WRITE_DELAY_MS);
  // The value that this control wrote, or took from the URL, last.
  const knownRef = useRef(normalize(value));

  const write = useEffectEvent(() => {
    const next = normalize(settledDraft);
    if (next === knownRef.current) return;
    knownRef.current = next;
    onWrite(next);
  });
  useEffect(() => write(), [settledDraft]);

  const followUrl = useEffectEvent(() => {
    const next = normalize(value);
    const address = new URLSearchParams(window.location.search).get(param) ?? '';
    // Next.js renders a change of the address some frames later: while the address is what this
    // control wrote, a render with another value is behind, and the moderator types on.
    if (next === knownRef.current || normalize(address) === knownRef.current) return;
    knownRef.current = next;
    setDraft(value);
  });
  useEffect(() => followUrl(), [value]);

  return [draft, setDraft] as const;
}

function keepText(text: string) {
  return text;
}

function trimText(text: string) {
  return text.trim();
}

function keepValidDate(text: string) {
  return toValidDate(text) ?? '';
}

type ModLogFiltersProps = {
  params: ModLogSearchParams;
  onChange: (patch: Partial<ModLogSearchParams>, options: { history: 'replace' | 'push' }) => void;
  /** Undefined until the `ModLogMeta` query returns them. */
  moderators: readonly { id: string; username: string }[] | undefined;
  moderatorsFailed: boolean;
  /** The element around the controls, so the screen can move the focus to them. */
  ref?: Ref<HTMLDivElement>;
};

/** The filters of the mod log: action types, moderator, days and search. */
export function ModLogFilters({
  params,
  onChange,
  moderators,
  moderatorsFailed,
  ref,
}: ModLogFiltersProps) {
  // Each change is a history entry, so Back takes it back.
  function pushChange(patch: Partial<ModLogSearchParams>) {
    onChange(patch, { history: 'push' });
  }

  const endsBeforeStart =
    params.from !== undefined && params.to !== undefined && params.to < params.from;

  return (
    // Two columns from 360 px: in less, a date does not fit into half of the screen.
    <div
      ref={ref}
      className="grid items-start gap-3 min-[22.5rem]:grid-cols-2 md:flex md:flex-wrap"
    >
      <TypesMenu types={params.types} onChange={(types) => pushChange({ types })} />
      <ModeratorSelect
        mods={params.mods}
        moderators={moderators}
        moderatorsFailed={moderatorsFailed}
        onChange={(mods) => pushChange({ mods })}
      />
      <DateField
        label="From"
        param="from"
        value={params.from}
        onChange={(from) => pushChange({ from })}
      />
      <DateField
        label="To"
        param="to"
        value={params.to}
        error={endsBeforeStart && 'Choose a day on or after the From day.'}
        onChange={(to) => pushChange({ to })}
      />
      <SearchField
        q={params.q}
        // Replace: Back leaves the page, not the letters of a search.
        onChange={(q) => onChange({ q }, { history: 'replace' })}
      />
    </div>
  );
}

type TypesMenuProps = {
  types: ModLogSearchParams['types'];
  onChange: (types: ModLogSearchParams['types']) => void;
};

function TypesMenu({ types, onChange }: TypesMenuProps) {
  // In the order of the menu, not of the URL.
  const selected = MOD_ACTION_TYPES.filter((type) => types.includes(type));
  const labels = selected.map((type) => MOD_ACTION_TYPE_LABELS[type]).join(', ');
  return (
    <div className="flex min-w-0 flex-col gap-1 md:w-44">
      {/* Hidden: the name of the button has it. A label element would take the place of its text. */}
      <span aria-hidden="true" className="text-sm font-medium text-fg">
        Action
      </span>
      <DropdownMenu
        trigger={
          // It looks like the select next to it. The inner span may shrink, so that long text is cut
          // with an ellipsis.
          <Button className="px-3 font-normal [&>span]:w-full [&>span]:min-w-0 [&>span]:justify-between">
            <span className="truncate">
              <VisuallyHidden>Action: </VisuallyHidden>
              {labels || 'All'}
            </span>
            <ChevronDown />
          </Button>
        }
      >
        {MOD_ACTION_TYPES.map((type) => (
          <DropdownMenuCheckboxItem
            key={type}
            checked={types.includes(type)}
            // The menu stays open: the moderator can pick several types.
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) =>
              onChange(checked ? [...types, type] : types.filter((each) => each !== type))
            }
          >
            {MOD_ACTION_TYPE_LABELS[type]}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenu>
    </div>
  );
}

type ModeratorSelectProps = Pick<ModLogFiltersProps, 'moderators' | 'moderatorsFailed'> & {
  mods: readonly string[];
  onChange: (mods: string[]) => void;
};

function ModeratorSelect({ mods, moderators, moderatorsFailed, onChange }: ModeratorSelectProps) {
  const [draft, setDraft] = useSearchParamDraft({
    param: 'mods',
    value: mods.join(','),
    normalize: keepText,
    onWrite: (value) => onChange(value === '' ? [] : value.split(',')),
  });
  const isListed = draft === '' || moderators?.some(({ username }) => username === draft);
  return (
    <Field label="Moderator" className="md:w-40">
      <Select value={draft} onChange={(event) => setDraft(event.target.value)}>
        {/* As in the Action menu. "All moderators" was cut under the text spacing of WCAG 1.4.12 (B4). */}
        <option value="">All</option>
        {/* A link can name several moderators, or one that does not exist (any more). */}
        {!isListed && <option value={draft}>{draft.replaceAll(',', ', ')}</option>}
        {moderators?.map(({ id, username }) => (
          <option key={id} value={username}>
            {username}
          </option>
        ))}
        {moderators === undefined && (
          <option disabled>
            {moderatorsFailed
              ? "Couldn't load the moderators. Reload the page."
              : 'Loading the moderators…'}
          </option>
        )}
      </Select>
    </Field>
  );
}

type DateFieldProps = {
  label: string;
  param: 'from' | 'to';
  value: string | undefined;
  error?: string | false;
  onChange: (value: string | undefined) => void;
};

function DateField({ label, param, value, error, onChange }: DateFieldProps) {
  const [draft, setDraft] = useSearchParamDraft({
    param,
    value: value ?? '',
    normalize: keepValidDate,
    onWrite: (next) => onChange(toValidDate(next)),
  });
  return (
    <Field label={label} error={error} className="md:w-40">
      <Input
        // With the default appearance, iOS Safari gives a date input a minimum width from the
        // longest date, content-box sizing and its own padding, so it overflows its column.
        className="appearance-none"
        type="date"
        min={MOD_LOG_MIN_DATE}
        max={MOD_LOG_MAX_DATE}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
    </Field>
  );
}

type SearchFieldProps = {
  q: string | undefined;
  onChange: (q: string | undefined) => void;
};

function SearchField({ q, onChange }: SearchFieldProps) {
  const [draft, setDraft] = useSearchParamDraft({
    param: 'q',
    value: q ?? '',
    normalize: trimText,
    onWrite: (value) => onChange(value === '' ? undefined : value),
  });
  return (
    <Field label="Search" className="col-span-full md:min-w-52 md:flex-1">
      <Input
        type="search"
        maxLength={MOD_LOG_SEARCH_MAX_LENGTH}
        placeholder="Title, text, author or reason"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
    </Field>
  );
}
