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

// The three moderation mutations return the same payload; `useModeration` handles it in one place.
export const MODERATION_PAYLOAD_FIELDS = graphql(`
  fragment ModerationPayloadFields on ModerationPayload {
    batchId
    results {
      contentId
      outcome
      handledBy {
        username
      }
      content {
        id
        status
      }
    }
  }
`);

export const APPROVE_CONTENT_MUTATION = graphql(`
  mutation ApproveContent($input: ApproveInput!) {
    approveContent(input: $input) {
      ...ModerationPayloadFields
    }
  }
`);

export const REMOVE_CONTENT_MUTATION = graphql(`
  mutation RemoveContent($input: RemoveInput!) {
    removeContent(input: $input) {
      ...ModerationPayloadFields
    }
  }
`);

export const BAN_AUTHOR_MUTATION = graphql(`
  mutation BanAuthor($input: BanInput!) {
    banAuthor(input: $input) {
      ...ModerationPayloadFields
    }
  }
`);

export const UNDO_MODERATION_MUTATION = graphql(`
  mutation UndoModeration($batchId: ID!) {
    undoModeration(batchId: $batchId) {
      batchId
      restored {
        ...QueueItemFields
      }
    }
  }
`);
