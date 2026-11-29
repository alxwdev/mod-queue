import { Kbd } from '@/components/ui/kbd';
import { useSettings } from '@/features/settings/use-settings';
import { getShortcut, type SingleKeyShortcutId } from './registry';

/** The key of a single-key shortcut as a `<kbd>` hint; nothing while those shortcuts are off. */
export function ShortcutHint({ id }: { id: SingleKeyShortcutId }) {
  const { shortcutsEnabled } = useSettings();
  if (!shortcutsEnabled) return null;

  return getShortcut(id).keys.map((key) => <Kbd key={key}>{key.toUpperCase()}</Kbd>);
}
