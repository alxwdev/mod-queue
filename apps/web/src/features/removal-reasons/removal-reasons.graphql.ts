import { graphql } from '@/gql';

export const REMOVAL_REASON_FIELDS = graphql(`
  fragment RemovalReasonFields on RemovalReason {
    id
    title
    messageTemplate
    archivedAt
  }
`);

// Without the variable: the active reasons, in their order.
export const REMOVAL_REASONS_QUERY = graphql(`
  query RemovalReasons($includeArchived: Boolean = false) {
    removalReasons(includeArchived: $includeArchived) {
      ...RemovalReasonFields
    }
  }
`);

export const CREATE_REMOVAL_REASON_MUTATION = graphql(`
  mutation CreateRemovalReason($input: RemovalReasonInput!) {
    createRemovalReason(input: $input) {
      ...RemovalReasonFields
    }
  }
`);

export const UPDATE_REMOVAL_REASON_MUTATION = graphql(`
  mutation UpdateRemovalReason($id: ID!, $input: RemovalReasonInput!) {
    updateRemovalReason(id: $id, input: $input) {
      ...RemovalReasonFields
    }
  }
`);

export const ARCHIVE_REMOVAL_REASON_MUTATION = graphql(`
  mutation ArchiveRemovalReason($id: ID!) {
    archiveRemovalReason(id: $id) {
      ...RemovalReasonFields
    }
  }
`);
