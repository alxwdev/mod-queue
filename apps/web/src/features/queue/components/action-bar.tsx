import { cva } from 'class-variance-authority';
import { Ban, Check, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSettings } from '@/features/settings/use-settings';
import { getAriaKeyShortcuts, type ShortcutId } from '@/features/shortcuts/registry';

const actionButtonVariants = cva('', {
  variants: {
    placement: {
      // On phone the preview footer is the bottom bar of the full-screen sheet: 44 px buttons
      // that share its width. The small padding and gap fit the three into 320 px.
      footer: 'max-md:h-11 max-md:flex-auto max-md:px-1',
      'bulk-bar': '',
    },
  },
});

type ActionBarProps = {
  onApprove: () => void;
  /** Opens the remove dialog. */
  onRemove: () => void;
  /** Opens the ban dialog. */
  onBan: () => void;
  /** Whether the shortcut keys act on the items of this bar; `true` by default. */
  hasShortcuts?: boolean;
  /** `"footer"`: the preview footer, the bottom bar on phone; `"bulk-bar"`: the toolbar row. */
  placement?: 'footer' | 'bulk-bar';
};

/** Approve, Remove… and Ban… for the item in the preview or for the selected items. */
export function ActionBar({
  onApprove,
  onRemove,
  onBan,
  hasShortcuts = true,
  placement = 'footer',
}: ActionBarProps) {
  const { shortcutsEnabled } = useSettings();
  const size = placement === 'footer' ? 'md' : 'sm';
  const className = actionButtonVariants({ placement });
  const keys = (id: ShortcutId) =>
    shortcutsEnabled && hasShortcuts ? getAriaKeyShortcuts(id) : undefined;

  return (
    <div className="flex items-center gap-2 max-md:gap-1.5">
      <Button
        variant="primary"
        size={size}
        className={className}
        aria-keyshortcuts={keys('approve')}
        onClick={onApprove}
      >
        <Check />
        Approve
      </Button>
      <Button
        size={size}
        className={className}
        aria-keyshortcuts={keys('remove')}
        onClick={onRemove}
      >
        <Trash2 />
        Remove…
      </Button>
      <Button size={size} className={className} aria-keyshortcuts={keys('ban')} onClick={onBan}>
        <Ban />
        Ban…
      </Button>
    </div>
  );
}
