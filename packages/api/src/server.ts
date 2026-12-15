import { ApolloServer, type ApolloServerPlugin } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import type { GraphQLContext } from './context';
import type { ErrorCode } from './errors';
import { MAX_BULK_IDS } from '@modqueue/shared';
import { aliasLimitRule, depthLimitRule, perParentQueryLimitRule } from './lib/query-limits';
import { resolvers } from './resolvers';
import { MAX_HISTORY } from './resolvers/content';
import { typeDefs } from './schema';
import { MAX_PAGE_SIZE as MAX_MOD_LOG_PAGE_SIZE } from './services/mod-log-service';
import { MAX_PAGE_SIZE as MAX_QUEUE_PAGE_SIZE } from './services/queue-service';

/** Sends an unexpected error to monitoring. */
export type ReportError = (error: Error, details: { operationName: string | null }) => void;

export interface CreateApolloServerOptions {
  reportError: ReportError;
  /** Masks the messages of unexpected errors and turns off the Sandbox landing page. */
  isProduction: boolean;
}

const INTERNAL_SERVER_ERROR: ErrorCode = 'INTERNAL_SERVER_ERROR';

// The schema has cycles (content → author → history → content), so one deep query or many
// aliases could make the server load a great many rows. The deepest operation of the app has
// 5 levels and no aliases (measured on 2026-12-12).
const MAX_QUERY_DEPTH = 8;
const MAX_ALIASES = 5;

// These fields have no DataLoader, because only the preview of one item asks for them (3 queries).
// Below a list, each runs once per item: without this limit, a 6-level query ran about 300 queries.
const MAX_PER_PARENT_QUERIES = 20;
const PER_PARENT_QUERY_LIMITS = {
  perParentFields: new Set(['Content.reports', 'Content.handledBy', 'Author.history']),
  // The lists that can be above them; the others hold no such field.
  listSizes: new Map([
    ['Query.queue', MAX_QUEUE_PAGE_SIZE],
    ['Query.modLog', MAX_MOD_LOG_PAGE_SIZE],
    ['Author.history', MAX_HISTORY],
    ['ModerationPayload.results', MAX_BULK_IDS],
    ['UndoPayload.restored', MAX_BULK_IDS],
  ]),
};

// Every error that the API or Apollo throws on purpose (bad input, not found, a failed
// validation) has a code. An error without a code, or with INTERNAL_SERVER_ERROR, is a bug or an
// outage. Apollo adds INTERNAL_SERVER_ERROR only when it formats the response.
function isUnexpected(code: unknown): boolean {
  return code === undefined || code === INTERNAL_SERVER_ERROR;
}

function reportErrorsPlugin(reportError: ReportError): ApolloServerPlugin<GraphQLContext> {
  return {
    requestDidStart() {
      return Promise.resolve({
        didEncounterErrors({ errors, operationName }) {
          for (const error of errors) {
            if (isUnexpected(error.extensions.code)) {
              // The original error has the useful stack trace.
              reportError(error.originalError ?? error, { operationName: operationName ?? null });
            }
          }
          return Promise.resolve();
        },
      });
    },
    // A failed context (for example, the database is down) never reaches didEncounterErrors.
    contextCreationDidFail({ error }) {
      reportError(error, { operationName: null });
      return Promise.resolve();
    },
  };
}

/** Creates the Apollo Server with the schema and the resolvers; the caller starts it. */
export function createApolloServer({
  reportError,
  isProduction,
}: CreateApolloServerOptions): ApolloServer<GraphQLContext> {
  return new ApolloServer<GraphQLContext>({
    typeDefs,
    resolvers,
    // The SDL is public in this repo, so turning introspection off would hide nothing.
    introspection: true,
    validationRules: [
      depthLimitRule(MAX_QUERY_DEPTH),
      aliasLimitRule(MAX_ALIASES),
      perParentQueryLimitRule(MAX_PER_PARENT_QUERIES, PER_PARENT_QUERY_LIMITS),
    ],
    plugins: [
      isProduction
        ? ApolloServerPluginLandingPageDisabled()
        : ApolloServerPluginLandingPageLocalDefault(),
      reportErrorsPlugin(reportError),
    ],
    formatError(formattedError) {
      if (!isProduction || !isUnexpected(formattedError.extensions?.code)) return formattedError;
      // The message of an unexpected error can show internals, such as SQL or file paths.
      return {
        message: 'Something went wrong on the server. Try again later.',
        locations: formattedError.locations,
        path: formattedError.path,
        extensions: { code: INTERNAL_SERVER_ERROR },
      };
    },
  });
}
