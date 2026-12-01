import { renderTemplate, type TemplateVars } from '@modqueue/shared';
import { useId } from 'react';

type MessagePreviewProps = {
  message: string;
  /** The placeholder values of the item that the preview shows. */
  vars: TemplateVars;
  /** Whether the message goes to more users than the one in the preview. */
  isBulk: boolean;
};

/** The message as the user gets it, with its placeholders filled in. */
export function MessagePreview({ message, vars, isBulk }: MessagePreviewProps) {
  const headingId = useId();

  return (
    // Off: the text changes with each key, and the moderator hears what they type.
    <section aria-labelledby={headingId} aria-live="off" className="flex flex-col gap-1">
      <h3 id={headingId} className="text-sm font-medium">
        Message preview
      </h3>
      {isBulk && (
        <p className="text-xs text-fg-muted">Placeholders are filled in for each author.</p>
      )}
      <p className="min-h-12 rounded-lg border border-line bg-canvas p-3 text-base break-words whitespace-pre-wrap">
        {renderTemplate(message, vars)}
      </p>
    </section>
  );
}
