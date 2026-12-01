import * as z from 'zod';
import { BAN_DURATION_DAYS, MAX_BULK_IDS } from '../constants';
import { findUnknownPlaceholders } from '../template';

const MIN_MESSAGE_LENGTH = 10;
/** The longest message to a user, after trimming. */
export const MAX_MESSAGE_LENGTH = 1000;

/** The items of one moderation command: 1 to `MAX_BULK_IDS` unique UUIDs. */
export const contentIdsSchema = z
  .array(z.uuid('This item id is not valid. Refresh the page and try again.'))
  .min(1, 'Select at least one item.')
  .max(MAX_BULK_IDS, `Select at most ${MAX_BULK_IDS} items.`)
  .refine((ids) => new Set(ids).size === ids.length, 'Select each item only once.');

/** The message to the user: trimmed, at most 1000 characters. */
export const messageSchema = z
  .string()
  .trim()
  .max(MAX_MESSAGE_LENGTH, `Shorten the message to ${MAX_MESSAGE_LENGTH} characters or fewer.`);

/** A ban length in days, or `null` for a permanent ban. */
export const banDurationDaysSchema = z
  .literal(BAN_DURATION_DAYS, 'Choose a ban of 1, 3, 7 or 30 days, or a permanent ban.')
  .nullable();

// A missing, null or empty message means that the user gets no message.
const optionalMessageSchema = messageSchema.nullish().transform((message) => message || null);

export const approveInputSchema = z.object({ contentIds: contentIdsSchema });

export const removeInputSchema = z.object({
  contentIds: contentIdsSchema,
  removalReasonId: z.uuid('Choose a removal reason.'),
  messageToUser: optionalMessageSchema,
});

export const banInputSchema = removeInputSchema.extend({ durationDays: banDurationDaysSchema });

export type RemoveInput = z.output<typeof removeInputSchema>;
export type BanInput = z.output<typeof banInputSchema>;

// The form is stricter than the API, which also takes a short message or an unknown placeholder.
const sentMessageSchema = messageSchema
  .min(MIN_MESSAGE_LENGTH, `Enter a message of at least ${MIN_MESSAGE_LENGTH} characters.`)
  .superRefine((message, ctx) => {
    const unknown = findUnknownPlaceholders(message);
    if (unknown.length === 0) return;
    const names = unknown.map((name) => `{{${name}}}`).join(', ');
    ctx.addIssue({
      code: 'custom',
      message: `Unknown placeholder${unknown.length === 1 ? '' : 's'} ${names}`,
    });
  });

const formFields = {
  removalReasonId: z.string().min(1, 'Choose a reason'),
  notifyUser: z.boolean(),
  // Not `messageSchema`: the form hides a message that is not sent, so its rules must not apply.
  messageToUser: z.string().trim().optional(),
};

/** The values of the remove and ban form. */
export const moderationFormSchema = z
  .discriminatedUnion('action', [
    z.object({ action: z.literal('remove'), ...formFields }),
    z.object({
      action: z.literal('ban'),
      ...formFields,
      duration: z.enum(['1', '3', '7', '30', 'permanent']),
      confirmPermanent: z.boolean().optional(),
    }),
  ])
  .superRefine((values, ctx) => {
    if (values.notifyUser) {
      const { error } = sentMessageSchema.safeParse(values.messageToUser ?? '');
      for (const { message } of error?.issues ?? []) {
        ctx.addIssue({ code: 'custom', message, path: ['messageToUser'] });
      }
    }
    if (
      values.action === 'ban' &&
      values.duration === 'permanent' &&
      values.confirmPermanent !== true
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Confirm that the ban is permanent.',
        path: ['confirmPermanent'],
      });
    }
  });

export type ModerationFormValues = z.infer<typeof moderationFormSchema>;
export type RemoveFormValues = Extract<ModerationFormValues, { action: 'remove' }>;
export type BanFormValues = Extract<ModerationFormValues, { action: 'ban' }>;

function toCommonInput(
  ids: string[],
  { removalReasonId, notifyUser, messageToUser }: ModerationFormValues,
): RemoveInput {
  return {
    contentIds: ids,
    removalReasonId,
    messageToUser: notifyUser ? (messageToUser ?? null) : null,
  };
}

/** Maps the values of the remove form to the API input. */
export function toRemoveInput(ids: string[], values: RemoveFormValues): RemoveInput {
  return toCommonInput(ids, values);
}

/** Maps the values of the ban form to the API input. */
export function toBanInput(ids: string[], values: BanFormValues): BanInput {
  const { duration } = values;
  return {
    ...toCommonInput(ids, values),
    durationDays: banDurationDaysSchema.parse(duration === 'permanent' ? null : Number(duration)),
  };
}
