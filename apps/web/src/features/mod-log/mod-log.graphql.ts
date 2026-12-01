import { graphql } from '@/gql';

export const MOD_LOG_ACTION_FIELDS = graphql(`
  fragment ModLogActionFields on ModAction {
    id
    type
    createdAt
    undoneAt
    reasonTitle
    moderator {
      id
      username
    }
    content {
      id
      type
      title
      body
    }
    author {
      id
      username
    }
  }
`);

export const MOD_LOG_QUERY = graphql(`
  query ModLog($first: Int!, $after: String, $filter: ModLogFilter!) {
    modLog(first: $first, after: $after, filter: $filter) {
      edges {
        cursor
        node {
          ...ModLogActionFields
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
      totalCount
    }
  }
`);

export const MOD_LOG_META_QUERY = graphql(`
  query ModLogMeta {
    moderators {
      id
      username
    }
  }
`);
