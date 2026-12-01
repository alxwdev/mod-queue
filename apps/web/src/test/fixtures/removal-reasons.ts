import type { RemovalReasonFieldsFragment } from '@/gql/graphql';

/** The `RemovalReasonFields` data of one reason as the API sends it, with the type name. */
export type RemovalReasonData = RemovalReasonFieldsFragment & { __typename: 'RemovalReason' };

/** The three active removal reasons of the default MSW handler. */
export const REMOVAL_REASONS: RemovalReasonData[] = [
  {
    __typename: 'RemovalReason',
    id: 'reason-spam',
    title: 'Spam',
    messageTemplate: 'Hi {{username}}, your content in {{community}} was removed: {{reason}}.',
    archivedAt: null,
  },
  {
    __typename: 'RemovalReason',
    id: 'reason-off-topic',
    title: 'Off-topic',
    messageTemplate: 'This does not fit {{community}}.',
    archivedAt: null,
  },
  {
    __typename: 'RemovalReason',
    id: 'reason-harassment',
    title: 'Harassment',
    messageTemplate: 'Hi {{username}}, the length of your ban: {{duration}}.',
    archivedAt: null,
  },
];

/** The archived removal reason of the default MSW handler, after the active ones. */
export const ARCHIVED_REMOVAL_REASON: RemovalReasonData = {
  __typename: 'RemovalReason',
  id: 'reason-old-rule',
  title: 'Old rule',
  messageTemplate: 'This rule of {{community}} does not exist any more.',
  archivedAt: '2026-10-01T12:00:00.000Z',
};

/** The reason of the fixtures with this id. */
export function findRemovalReason(id: string): RemovalReasonData {
  const reason = [...REMOVAL_REASONS, ARCHIVED_REMOVAL_REASON].find((each) => each.id === id);
  if (!reason) throw new Error(`No removal reason with the id ${id} in the fixtures.`);
  return reason;
}
