/** A group of the shortcut help dialog. */
export type ShortcutGroup = 'navigation' | 'selection' | 'actions' | 'general';

type Shortcut = {
  id: string;
  /**
   * The `KeyboardEvent.key` values of the shortcut, letters in lowercase. A key with a modifier has
   * the form of `aria-keyshortcuts` (`Control+Enter`).
   */
  keys: readonly string[];
  label: string;
  group: ShortcutGroup;
  /** Turned off by the setting "Single-key shortcuts" (WCAG 2.1.4). */
  singleKey: boolean;
};

/**
 * The rows of the keyboard table in `docs/plan/architecture.md`: the one source of `useHotkeys`,
 * the help dialog and `aria-keyshortcuts`. `j` and `k` are two entries, so each key has its own
 * handler.
 */
export const SHORTCUTS = [
  { id: 'next', keys: ['j'], label: 'Next item', group: 'navigation', singleKey: true },
  { id: 'previous', keys: ['k'], label: 'Previous item', group: 'navigation', singleKey: true },
  {
    id: 'listNavigation',
    keys: ['ArrowDown', 'ArrowUp', 'Home', 'End'],
    label: 'Next / previous, first / last loaded item',
    group: 'navigation',
    singleKey: false,
  },
  {
    id: 'open',
    keys: ['Enter'],
    label: 'Move the focus to the preview (desktop) or open the item sheet',
    group: 'navigation',
    singleKey: false,
  },
  {
    id: 'escape',
    keys: ['Escape'],
    label: 'Close the sheet, clear the selection or leave the preview',
    group: 'navigation',
    singleKey: false,
  },
  {
    id: 'toggleSelect',
    keys: ['x'],
    label: 'Select / deselect the current item',
    group: 'selection',
    singleKey: true,
  },
  {
    id: 'listToggleSelect',
    keys: [' '],
    label: 'Select / deselect the current item',
    group: 'selection',
    singleKey: false,
  },
  { id: 'approve', keys: ['a'], label: 'Approve', group: 'actions', singleKey: true },
  { id: 'remove', keys: ['r'], label: 'Remove…', group: 'actions', singleKey: true },
  { id: 'ban', keys: ['b'], label: 'Ban author…', group: 'actions', singleKey: true },
  { id: 'undo', keys: ['z'], label: 'Undo the last action', group: 'actions', singleKey: true },
  // Not a single key: it undoes also while the single-key shortcuts are off.
  {
    id: 'undoWithModifier',
    keys: ['Control+z', 'Meta+z'],
    label: 'Undo the last action, also with single-key shortcuts off',
    group: 'actions',
    singleKey: false,
  },
  {
    id: 'submit',
    keys: ['Control+Enter', 'Meta+Enter'],
    label: 'Submit the remove or ban dialog',
    group: 'actions',
    singleKey: false,
  },
  { id: 'help', keys: ['?'], label: 'Keyboard shortcuts', group: 'general', singleKey: true },
] as const satisfies readonly Shortcut[];

export type ShortcutId = (typeof SHORTCUTS)[number]['id'];

/** Returns the registry entry of `id`. */
export function getShortcut(id: ShortcutId) {
  const shortcut = SHORTCUTS.find((entry) => entry.id === id);
  if (!shortcut) throw new Error(`Unknown shortcut "${id}".`);
  return shortcut;
}

function toAriaKey(key: string): string {
  // The space key is `' '` in `KeyboardEvent.key`; WAI-ARIA writes it as a word.
  if (key === ' ') return 'Space';
  // WAI-ARIA names the key that types a character: `?` is Shift + `/` on the US layout.
  if (key === '?') return 'Shift+/';
  return key.length === 1 ? key.toUpperCase() : key;
}

/** Returns the `aria-keyshortcuts` value of a shortcut: `A`, `Space`, `Control+Enter Meta+Enter`. */
export function getAriaKeyShortcuts(id: ShortcutId): string {
  return getShortcut(id).keys.map(toAriaKey).join(' ');
}
