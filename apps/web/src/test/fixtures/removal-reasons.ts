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
  },
  {
    __typename: 'RemovalReason',
    id: 'reason-off-topic',
    title: 'Off-topic',
    messageTemplate: 'This does not fit {{community}}.',
  },
  {
    __typename: 'RemovalReason',
    id: 'reason-harassment',
    title: 'Harassment',
    messageTemplate: 'Hi {{username}}, the length of your ban: {{duration}}.',
  },
];
