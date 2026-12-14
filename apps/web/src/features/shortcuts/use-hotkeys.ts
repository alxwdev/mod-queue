import { useEffect, useEffectEvent } from 'react';
import { useSettings } from '@/features/settings/use-settings';
import { SHORTCUTS, type ShortcutId } from './registry';

type HotkeyHandlers = Partial<Record<ShortcutId, (event: KeyboardEvent) => void>>;

// A key typed into these goes into the text.
const EDITABLE =
  'input, textarea, select, [contenteditable], [role="textbox"], [role="combobox"], [role="searchbox"]';

// Held down, only these repeat: a repeated action would act on the next items too.
const REPEATABLE: ReadonlySet<ShortcutId> = new Set(['next', 'previous']);

function isIgnoredTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(EDITABLE)) return true;
  // The typeahead of a Radix menu does not prevent the letter keys (owner's choice in 7.4).
  if (target.closest('[role="menu"]')) return true;
  const dialog = target.closest('[role="dialog"], [role="alertdialog"]');
  return dialog !== null && dialog.getAttribute('data-hotkeys-scope') !== 'queue';
}

function findShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return undefined;
  // Windows reports AltGr, which types characters on some layouts, as Ctrl + Alt.
  if (event.altKey) return undefined;
  // `?` needs Shift on most layouts; a letter with Shift is not a shortcut.
  if (event.shiftKey && event.key !== '?') return undefined;
  if (isIgnoredTarget(event.target)) return undefined;
  // The registry writes a key with Ctrl or ⌘ as `Control+z` or `Meta+z`.
  const modifier = event.ctrlKey ? 'Control+' : event.metaKey ? 'Meta+' : '';
  const key = modifier + shortcutKey(event);
  return SHORTCUTS.find((shortcut) => shortcut.keys.some((entry) => entry === key));
}

function shortcutKey(event: KeyboardEvent) {
  if (event.key.length !== 1) return event.key;
  // `key` follows the keyboard layout; Caps Lock makes a letter uppercase.
  const typed = event.key.toLowerCase();
  if (/^[a-z]$/.test(typed)) return typed;
  // A letter of a non-Latin layout, such as "о" on the J key: the place of the key, as on QWERTY.
  const place = /^Key([A-Z])$/.exec(event.code)?.[1];
  return place ? place.toLowerCase() : typed;
}

/**
 * Calls the handler of a registry shortcut when its key is pressed in the document, except while
 * the moderator types or works in a menu or a dialog.
 */
export function useHotkeys(
  handlers: HotkeyHandlers,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const { shortcutsEnabled } = useSettings();

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const shortcut = findShortcut(event);
    if (!shortcut) return;
    if (shortcut.singleKey && !shortcutsEnabled) return;
    if (event.repeat && !REPEATABLE.has(shortcut.id)) return;
    handlers[shortcut.id]?.(event);
  });

  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [enabled]);
}
