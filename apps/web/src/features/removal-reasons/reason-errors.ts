import { CombinedGraphQLErrors } from '@apollo/client';
import { z } from 'zod';

/** The text for a reason that the API does not know, for example after a demo reset. */
export const REASON_GONE_MESSAGE = 'This reason does not exist any more. Reload the page.';

const fieldErrorsSchema = z.object({
  title: z.array(z.string()).optional(),
  messageTemplate: z.array(z.string()).optional(),
});

function extensionsOf(error: unknown) {
  return CombinedGraphQLErrors.is(error) ? error.errors[0]?.extensions : undefined;
}

/** Whether the API does not know the reason. */
export function isReasonGone(error: unknown) {
  return extensionsOf(error)?.code === 'NOT_FOUND';
}

/** The messages of a `BAD_USER_INPUT` error for the fields of the reason form. */
export function readFieldErrors(error: unknown): z.output<typeof fieldErrorsSchema> {
  return fieldErrorsSchema.safeParse(extensionsOf(error)?.fieldErrors).data ?? {};
}
