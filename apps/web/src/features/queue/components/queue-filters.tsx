import {
  CONTENT_TYPE_LABELS,
  CONTENT_TYPES,
  QUEUE_AGE_LABELS,
  QUEUE_AGES,
  QUEUE_SORT_LABELS,
  QUEUE_SORTS,
  REPORT_REASON_LABELS,
  REPORT_REASONS,
} from '@modqueue/shared';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { type Ref, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Sheet } from '@/components/ui/sheet';
import type { QueueSearchParams } from '@/features/queue/lib/queue-search-params';

// The radio value of "no age filter": the URL has no age then.
const ANY_AGE = 'ANY';

type Option<Value extends string> = { value: Value; label: string };

const reasonOptions = REPORT_REASONS.map((value) => ({
  value,
  label: REPORT_REASON_LABELS[value],
}));
const typeOptions = CONTENT_TYPES.map((value) => ({ value, label: CONTENT_TYPE_LABELS[value] }));
const ageOptions = [
  { value: ANY_AGE, label: 'Any age' },
  ...QUEUE_AGES.map((value) => ({ value, label: QUEUE_AGE_LABELS[value] })),
];
const sortOptions = QUEUE_SORTS.map((value) => ({ value, label: QUEUE_SORT_LABELS[value] }));

/** The filters and the sort, without the open item. */
type QueueChoices = Pick<QueueSearchParams, 'reasons' | 'types' | 'communities' | 'age' | 'sort'>;

function choicesOf({ reasons, types, communities, age, sort }: QueueSearchParams): QueueChoices {
  return { reasons, types, communities, age, sort };
}

function toggle<Value>(list: readonly Value[], value: Value, on: boolean) {
  return on ? [...list, value] : list.filter((item) => item !== value);
}

// A Radix radio group gives its value as a string; an unknown value gives undefined.
function ageOf(value: string) {
  return QUEUE_AGES.find((age) => age === value);
}

function sortOf(value: string) {
  return QUEUE_SORTS.find((sort) => sort === value);
}

type QueueFiltersProps = {
  params: QueueSearchParams;
  onChange: (patch: Partial<QueueSearchParams>) => void;
  /** Undefined until the `QueueMeta` query returns them. */
  communities: readonly { slug: string; name: string }[] | undefined;
  communitiesFailed: boolean;
  /** The element around the controls, so the toolbar can move the focus to them. */
  ref?: Ref<HTMLDivElement>;
};

/**
 * The filter and sort controls: a menu for each from md, and below md one Filters button that
 * opens a sheet. CSS picks the layout, so nothing moves when the page loads.
 */
export function QueueFilters({ ref, ...props }: QueueFiltersProps) {
  return (
    <div ref={ref} className="ml-auto flex items-center gap-2">
      <FilterMenus {...props} />
      <FiltersSheet {...props} />
    </div>
  );
}

type ControlsProps = Omit<QueueFiltersProps, 'ref'>;

function communitiesMessage(communitiesFailed: boolean) {
  return communitiesFailed
    ? "Couldn't load the communities. Reload the page."
    : 'Loading the communities…';
}

function FilterMenus({ params, onChange, communities, communitiesFailed }: ControlsProps) {
  const communityOptions = communities?.map(({ slug, name }) => ({ value: slug, label: name }));

  return (
    <div className="hidden items-center gap-2 md:flex">
      <CheckboxMenu
        label="Reason"
        options={reasonOptions}
        values={params.reasons}
        onChange={(reasons) => onChange({ reasons })}
      />
      <CheckboxMenu
        label="Type"
        options={typeOptions}
        values={params.types}
        onChange={(types) => onChange({ types })}
      />
      <CheckboxMenu
        label="Community"
        options={communityOptions}
        values={params.communities}
        onChange={(communities) => onChange({ communities })}
        message={communitiesMessage(communitiesFailed)}
      />
      <RadioMenu
        label="Age"
        options={ageOptions}
        value={params.age ?? ANY_AGE}
        onChange={(value) => onChange({ age: ageOf(value) })}
      />
      <RadioMenu
        label={`Sort: ${QUEUE_SORT_LABELS[params.sort]}`}
        options={sortOptions}
        value={params.sort}
        onChange={(value) => {
          const sort = sortOf(value);
          if (sort) onChange({ sort });
        }}
      />
    </div>
  );
}

// An element, not a component: the menu passes its trigger props through `asChild`, and a
// component would have to forward them.
function menuTrigger(label: string) {
  return (
    <Button size="sm" className="gap-1.5 pr-2">
      {label}
      <ChevronDown />
    </Button>
  );
}

function keepMenuOpen(event: Event) {
  // A checkbox item closes the menu by default; the moderator often picks several values.
  event.preventDefault();
}

type CheckboxMenuProps<Value extends string> = {
  label: string;
  /** Undefined while the options load: the menu shows `message` instead. */
  options: readonly Option<Value>[] | undefined;
  values: readonly Value[];
  onChange: (values: Value[]) => void;
  message?: string;
};

function CheckboxMenu<Value extends string>({
  label,
  options,
  values,
  onChange,
  message,
}: CheckboxMenuProps<Value>) {
  return (
    <DropdownMenu trigger={menuTrigger(label)}>
      {options === undefined ? (
        // A menu item, not plain text: a menu must hold items.
        <DropdownMenuItem disabled>{message}</DropdownMenuItem>
      ) : (
        options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={values.includes(option.value)}
            onSelect={keepMenuOpen}
            onCheckedChange={(checked) => onChange(toggle(values, option.value, checked))}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))
      )}
    </DropdownMenu>
  );
}

type RadioMenuProps = {
  label: string;
  options: readonly Option<string>[];
  value: string;
  onChange: (value: string) => void;
};

function RadioMenu({ label, options, value, onChange }: RadioMenuProps) {
  return (
    <DropdownMenu trigger={menuTrigger(label)}>
      <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
        {options.map((option) => (
          <DropdownMenuRadioItem key={option.value} value={option.value}>
            {option.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenu>
  );
}

function FiltersSheet({ params, onChange, communities, communitiesFailed }: ControlsProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => choicesOf(params));

  function handleOpenChange(nextOpen: boolean) {
    // Each opening starts from the URL: choices that were not applied are dropped.
    if (nextOpen) setDraft(choicesOf(params));
    setOpen(nextOpen);
  }

  function apply() {
    onChange(draft);
    setOpen(false);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={handleOpenChange}
      side="full"
      title="Filters"
      trigger={
        <Button size="sm" className="gap-1.5 md:hidden">
          <SlidersHorizontal />
          Filters
        </Button>
      }
      footer={
        <Button variant="primary" size="lg" className="flex-1" onClick={apply}>
          Apply
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <CheckboxFieldset
          legend="Reason"
          options={reasonOptions}
          values={draft.reasons}
          onChange={(reasons) => setDraft({ ...draft, reasons })}
        />
        <CheckboxFieldset
          legend="Type"
          options={typeOptions}
          values={draft.types}
          onChange={(types) => setDraft({ ...draft, types })}
        />
        <CheckboxFieldset
          legend="Community"
          options={communities?.map(({ slug, name }) => ({ value: slug, label: name }))}
          values={draft.communities}
          onChange={(selected) => setDraft({ ...draft, communities: selected })}
          message={communitiesMessage(communitiesFailed)}
        />
        <RadioGroup
          label="Age"
          value={draft.age ?? ANY_AGE}
          onValueChange={(value) => setDraft({ ...draft, age: ageOf(value) })}
        >
          {ageOptions.map((option) => (
            <RadioGroupItem key={option.value} value={option.value} label={option.label} />
          ))}
        </RadioGroup>
        <RadioGroup
          label="Sort"
          value={draft.sort}
          onValueChange={(value) => setDraft({ ...draft, sort: sortOf(value) ?? draft.sort })}
        >
          {sortOptions.map((option) => (
            <RadioGroupItem key={option.value} value={option.value} label={option.label} />
          ))}
        </RadioGroup>
      </div>
    </Sheet>
  );
}

function CheckboxFieldset<Value extends string>({
  legend,
  options,
  values,
  onChange,
  message,
}: Omit<CheckboxMenuProps<Value>, 'label'> & { legend: string }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium text-fg">{legend}</legend>
      {options === undefined ? (
        <p className="text-sm text-fg-muted">{message}</p>
      ) : (
        options.map((option) => (
          <Checkbox
            key={option.value}
            label={option.label}
            checked={values.includes(option.value)}
            onCheckedChange={(checked) => onChange(toggle(values, option.value, checked === true))}
          />
        ))
      )}
    </fieldset>
  );
}
