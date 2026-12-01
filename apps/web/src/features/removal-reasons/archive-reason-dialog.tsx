'use client';

import { AlertDialog } from '@/components/ui/alert-dialog';

type ArchiveReasonDialogProps = {
  open: boolean;
  /** The title of the reason to archive. */
  title: string;
  onOpenChange: (open: boolean) => void;
  /** The dialog closes by itself. */
  onConfirm: () => void;
  /** Moves the focus when the dialog has closed. */
  onCloseAutoFocus: (event: Event) => void;
};

/** Asks to confirm that a removal reason is archived, which cannot be undone. */
export function ArchiveReasonDialog({
  open,
  title,
  onOpenChange,
  onConfirm,
  onCloseAutoFocus,
}: ArchiveReasonDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      // A title can be one long word.
      title={<span className="wrap-anywhere">Archive “{title}”?</span>}
      description="Moderators can no longer pick this reason. Past removals keep it. You can't restore it."
      confirmLabel="Archive"
      confirmVariant="danger"
      onConfirm={onConfirm}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
