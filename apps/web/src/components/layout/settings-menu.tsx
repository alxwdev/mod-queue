'use client';

import { Settings } from 'lucide-react';
import { useRef } from 'react';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { useSettings } from '@/features/settings/use-settings';

type SettingsMenuProps = {
  /** Opens the shortcuts dialog; `returnFocusTo` is the menu's button, because the item goes away. */
  onOpenShortcuts: (returnFocusTo: HTMLElement | null) => void;
};

/** The header menu with the moderator's settings. */
export function SettingsMenu({ onOpenShortcuts }: SettingsMenuProps) {
  const { shortcutsEnabled, updateSettings } = useSettings();
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <DropdownMenu
      align="end"
      trigger={
        <IconButton ref={triggerRef} label="Settings" variant="ghost" size="sm">
          <Settings />
        </IconButton>
      }
    >
      <DropdownMenuCheckboxItem
        checked={shortcutsEnabled}
        onCheckedChange={(checked) => updateSettings({ shortcutsEnabled: checked })}
      >
        Single-key shortcuts
      </DropdownMenuCheckboxItem>
      {/* pl-8: the text lines up with the text of the checkbox item. */}
      <DropdownMenuItem className="pl-8" onSelect={() => onOpenShortcuts(triggerRef.current)}>
        Keyboard shortcuts
      </DropdownMenuItem>
    </DropdownMenu>
  );
}
