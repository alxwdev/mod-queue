import { type ReactNode, type RefObject, useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { useToastHost } from '@/components/ui/toast';
import { PreviewPane, type PreviewPaneHandle } from './preview-pane';

type ItemSheetProps = {
  open: boolean;
  /** The item to show; it stays while the sheet slides out. */
  contentId: string | null;
  /** `"right"` on tablet, `"full"` (the whole screen) on phone. */
  side: 'right' | 'full';
  /** Called on X, `Esc` and a click outside; the parent closes the sheet through `open`. */
  onClose: () => void;
  /** Moves the focus when the sheet has closed, for example back to the row. */
  onCloseAutoFocus: (event: Event) => void;
  /** The action bar in the preview footer; on phone it is the bottom bar of the sheet. */
  actions?: ReactNode;
  /** The preview of the item that the sheet shows; it gets the focus on open. */
  previewRef: RefObject<PreviewPaneHandle | null>;
};

/** The preview of a queue item in a sheet, below desktop width. */
export function ItemSheet({
  open,
  contentId,
  side,
  onClose,
  onCloseAutoFocus,
  actions,
  previewRef,
}: ItemSheetProps) {
  // The toasts of the actions in the sheet must be in it: the sheet is modal, so screen readers
  // and Tab do not reach the rest of the page, and the Undo of a toast would be out of reach.
  const [toastHost, setToastHost] = useState<HTMLElement | null>(null);
  useToastHost(open ? toastHost : null);

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title="Report details"
      side={side}
      // The preview scrolls itself and keeps its action bar at the bottom of the sheet.
      fillBody
      // The heading of the item, not the title of the sheet: NVDA says the title on open anyway
      // (docs/accessibility.md).
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        previewRef.current?.focus();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      data-hotkeys-scope="queue"
    >
      {contentId !== null && (
        <PreviewPane ref={previewRef} key={contentId} contentId={contentId} actions={actions} />
      )}
      {/* No box of its own: the toast viewport is fixed. */}
      <div ref={setToastHost} className="contents" />
    </Sheet>
  );
}
