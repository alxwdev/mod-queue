'use client';

import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type RadioGroupProps = Omit<
  ComponentProps<typeof RadioGroupPrimitive.Root>,
  'aria-label' | 'aria-labelledby'
> & {
  /** The visible name of the group. */
  label: ReactNode;
  /** A hint below the group label, linked through `aria-describedby`. */
  description?: ReactNode;
};

/** A labelled group of RadioGroupItems; the arrow keys move between them and select. */
export function RadioGroup({
  label,
  description,
  className,
  onFocus,
  onBlur,
  children,
  ...props
}: RadioGroupProps) {
  const id = useId();
  const [hasFocus, setHasFocus] = useState(false);
  const labelId = `${id}-label`;
  const descriptionId = description ? `${id}-description` : undefined;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span className="flex flex-col">
        <span id={labelId} className="text-sm font-medium text-fg">
          {label}
        </span>
        {description && (
          <span id={descriptionId} className="text-xs text-fg-muted">
            {description}
          </span>
        )}
      </span>
      <RadioGroupPrimitive.Root
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        className="flex flex-col gap-2"
        {...props}
        // A focus scope (a dialog) takes the group for its first control, so Shift+Tab on an item of
        // the group would go out of the dialog, and Radix would bring the focus back to the item.
        // While an item has the focus, only the item is a tab stop. Without the focus the prop must
        // be absent: undefined would replace the tab stop of Radix.
        {...(hasFocus && { tabIndex: -1 })}
        onFocus={(event) => {
          onFocus?.(event);
          setHasFocus(true);
        }}
        onBlur={(event) => {
          onBlur?.(event);
          if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false);
        }}
      >
        {children}
      </RadioGroupPrimitive.Root>
    </div>
  );
}

type RadioGroupItemProps = Omit<ComponentProps<typeof RadioGroupPrimitive.Item>, 'children'> & {
  /** The visible label; a click on it selects the item too. */
  label: ReactNode;
  /** A hint below the label, linked through `aria-describedby`. */
  description?: ReactNode;
};

/** One option of a RadioGroup. */
export function RadioGroupItem({
  label,
  description,
  id,
  className,
  ...props
}: RadioGroupItemProps) {
  const generatedId = useId();
  const itemId = id ?? generatedId;
  const descriptionId = description ? `${itemId}-description` : undefined;

  return (
    <span className={cn('flex items-start gap-2', className)}>
      <RadioGroupPrimitive.Item
        id={itemId}
        aria-describedby={descriptionId}
        // The ::before is the touch target: 24 × 24 px around the 16 px circle (design.md). Its
        // inset counts from inside the 1 px border.
        className="peer relative mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface before:absolute before:-inset-1.25 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-accent"
        {...props}
      >
        {/* Forced colors drop backgrounds, except a system colour: CanvasText keeps the dot. */}
        <RadioGroupPrimitive.Indicator className="size-2 rounded-full bg-accent forced-colors:bg-[CanvasText]" />
      </RadioGroupPrimitive.Item>
      {/* min-w-0: a long word breaks; without it, the word makes the group wider than its parent. */}
      <span className="flex min-w-0 flex-col break-words peer-disabled:opacity-50">
        <label htmlFor={itemId} className="text-sm text-fg">
          {label}
        </label>
        {description && (
          <span id={descriptionId} className="text-xs text-fg-muted">
            {description}
          </span>
        )}
      </span>
    </span>
  );
}
