import type { ModerationFormValues } from '@modqueue/shared';

export type ModerationMode = ModerationFormValues['action'];

/** The values of the remove or ban form when the dialog opens; a ban starts with the shortest. */
export function formDefaults(mode: ModerationMode): ModerationFormValues {
  // `''`, not undefined: with a missing reason the schema skips its other rules.
  const common = { removalReasonId: '', notifyUser: true, messageToUser: '' };
  return mode === 'remove'
    ? { action: 'remove', ...common }
    : { action: 'ban', ...common, duration: '1', confirmPermanent: false };
}
