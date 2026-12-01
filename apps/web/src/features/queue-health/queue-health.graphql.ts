import { graphql } from '@/gql';

export const QUEUE_HEALTH_QUERY = graphql(`
  query QueueHealth {
    queueHealth {
      summary {
        pendingCount
        reportsLast24h
        handledLast24h
        medianMinutesLast24h
      }
      reportsPerHour(hours: 48) {
        hour
        count
      }
      medianTimeToAction(days: 14) {
        day
        medianMinutes
      }
      topReasons(days: 14, limit: 6) {
        reason
        count
      }
    }
  }
`);
