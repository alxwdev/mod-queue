import { cva } from 'class-variance-authority';
import { Ban, Check, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { useSettings } from '@/features/settings/use-settings';
import { getAriaKeyShortcuts, type ShortcutId } from '@/features/shortcuts/registry';

const actionButtonVariants = cva(
  // aria-disabled keeps a button focusable, so the keyboard reaches the reason in its tooltip.
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
  {
    variants: {
      placement: {
        // On phone the preview footer is the bottom bar of the full-screen sheet: 44 px buttons
        // that share its width. The small padding and gap fit the three into 320 px.
        footer: 'max-md:h-11 max-md:flex-auto max-md:px-1',
        'bulk-bar': '',
      },
    },
  },
);

const UNAVAILABLE_REASON = 'Available after task 9.2';

type ActionBarProps = {
  onApprove: () => void;
  /** Whether the shortcut keys act on the items of this bar; `true` by default. */
  hasShortcuts?: boolean;
  /** `"footer"`: the preview footer, the bottom bar on phone; `"bulk-bar"`: the toolbar row. */
  placement?: 'footer' | 'bulk-bar';
};

/** Approve, Remove… and Ban… for the item in the preview or for the selected items. */
export function ActionBar({
  onApprove,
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
      {/* Task 9.2 adds the dialogs that these two open. */}
      <Tooltip content={UNAVAILABLE_REASON}>
        <Button
          size={size}
          className={className}
          aria-keyshortcuts={keys('remove')}
          aria-disabled="true"
        >
          <Trash2 />
          Remove…
        </Button>
      </Tooltip>
      <Tooltip content={UNAVAILABLE_REASON}>
        <Button
          size={size}
          className={className}
          aria-keyshortcuts={keys('ban')}
          aria-disabled="true"
        >
          <Ban />
          Ban…
        </Button>
      </Tooltip>
    </div>
  );
}
