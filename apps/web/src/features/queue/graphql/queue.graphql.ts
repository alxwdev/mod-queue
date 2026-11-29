import { graphql } from '@/gql';

export const QUEUE_ITEM_FIELDS = graphql(`
  fragment QueueItemFields on Content {
    id
    type
    title
    body
    status
    firstReportedAt
    reportCount
    reasonCounts {
      reason
      count
    }
    community {
      id
      slug
      name
    }
    author {
      id
      username
    }
  }
`);

export const CONTENT_PREVIEW_FIELDS = graphql(`
  fragment ContentPreviewFields on Content {
    ...QueueItemFields
    parentTitle
    createdAt
    handledBy {
      id
      username
    }
    reports(first: 5) {
      id
      reason
      note
      createdAt
    }
    author {
      id
      createdAt
      stats {
        removals
        bans
      }
      activeBan {
        createdAt
        expiresAt
      }
      history(first: 10) {
        id
        type
        createdAt
        reasonTitle
        banDurationDays
        moderator {
          id
          username
        }
      }
    }
  }
`);

export const QUEUE_QUERY = graphql(`
  query Queue($first: Int!, $after: String, $filter: QueueFilter!, $sort: QueueSort!) {
    queue(first: $first, after: $after, filter: $filter, sort: $sort) {
      edges {
        cursor
        node {
          ...QueueItemFields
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

export const CONTENT_PREVIEW_QUERY = graphql(`
  query ContentPreview($id: ID!) {
    content(id: $id) {
      ...ContentPreviewFields
    }
  }
`);

export const QUEUE_META_QUERY = graphql(`
  query QueueMeta {
    communities {
      id
      slug
      name
    }
  }
`);
