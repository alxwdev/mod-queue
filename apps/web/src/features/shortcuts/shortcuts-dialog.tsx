'use client';

import { Dialog } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { Switch } from '@/components/ui/switch';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { useSettings } from '@/features/settings/use-settings';
import { SHORTCUTS, type ShortcutGroup } from './registry';

const GROUPS: readonly { id: ShortcutGroup; caption: string }[] = [
  { id: 'navigation', caption: 'Navigation' },
  { id: 'selection', caption: 'Selection' },
  { id: 'actions', caption: 'Actions' },
  { id: 'general', caption: 'General' },
];

// The registry holds `KeyboardEvent.key` values; these are the names printed on the keys.
const KEY_NAMES = new Map([
  [' ', 'Space'],
  ['ArrowDown', '↓'],
  ['ArrowUp', '↑'],
  ['Escape', 'Esc'],
  ['Control+Enter', 'Ctrl + Enter'],
  ['Meta+Enter', '⌘ + Enter'],
  ['Control+z', 'Ctrl + Z'],
  ['Meta+z', '⌘ + Z'],
]);

function keyName(key: string): string {
  return KEY_NAMES.get(key) ?? (key.length === 1 ? key.toUpperCase() : key);
}

type ShortcutsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The element that gets the focus back when the dialog closes: the control that opened it. */
  returnFocusTo: HTMLElement | null;
};

/** The keyboard shortcuts by group, with the switch that turns the single-key ones off. */
export function ShortcutsDialog({ open, onOpenChange, returnFocusTo }: ShortcutsDialogProps) {
  const { shortcutsEnabled, updateSettings } = useSettings();

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Keyboard shortcuts"
      description="Actions apply to the selected items, or to the current item when nothing is selected."
      // Radix returns the focus only to a Dialog trigger, and this dialog has three openers.
      onCloseAutoFocus={() => returnFocusTo?.focus()}
    >
      <div className="flex flex-col gap-6">
        <Switch
          label="Single-key shortcuts"
          description="If the single keys do nothing, press NVDA + Space with NVDA, or Narrator + Space with Narrator."
          checked={shortcutsEnabled}
          onCheckedChange={(checked) => updateSettings({ shortcutsEnabled: checked })}
        />
        {GROUPS.map((group) => (
          // Fixed layout: the action column starts at the same place in every group.
          <table key={group.id} className="w-full table-fixed text-sm">
            <caption className="pb-1 text-left text-xs font-medium text-fg-muted">
              {group.caption}
            </caption>
            {/* Screen readers name the cells by these headers; the screen needs none. */}
            <thead>
              <tr>
                <th scope="col" className="w-2/5 p-0">
                  <VisuallyHidden>Keys</VisuallyHidden>
                </th>
                <th scope="col" className="p-0">
                  <VisuallyHidden>Action</VisuallyHidden>
                </th>
              </tr>
            </thead>
            <tbody>
              {SHORTCUTS.filter((shortcut) => shortcut.group === group.id).map((shortcut) => (
                <tr key={shortcut.id} className="border-t border-line">
                  <td className="py-1.5 pr-4 align-top">
                    <span className="flex flex-wrap gap-1">
                      {shortcut.keys.map((key) => (
                        <Kbd key={key}>{keyName(key)}</Kbd>
                      ))}
                    </span>
                  </td>
                  <td className="py-1.5 align-top">{shortcut.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </Dialog>
  );
}
