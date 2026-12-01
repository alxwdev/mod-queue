import { graphql } from '@/gql';

export const REMOVAL_REASON_FIELDS = graphql(`
  fragment RemovalReasonFields on RemovalReason {
    id
    title
    messageTemplate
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
