# 0002. The GraphQL API is a package, mounted in Next.js

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

The console needs an API for the queue, the moderation actions, the mod log, the queue health stats and the removal reasons. The app is deployed on Vercel, with a preview deployment for each pull request.

We considered these options:

- A second Vercel project for the API: the app then needs CORS, the URL of the matching API preview for each app preview, and a bypass of Vercel Deployment Protection between the two.
- The API code inside `app/` of Next.js: one deployment, but no boundary between the backend and the UI.
- A package that does not know Next.js, mounted by the app as one route.

## Decision

`packages/api` holds the schema, the resolvers, the services and Prisma. Its `createGraphQLHandler()` answers a Web Fetch API `Request` and imports nothing from Next.js.

The app mounts it as the route handler `/api/graphql` (`apps/web/src/app/api/graphql/route.ts`, through `src/server/graphql.ts`). The same package also runs standalone: `pnpm dev:api` starts it with Apollo Sandbox on port 4000.

## Consequences

- The browser calls the API on the same origin: no CORS, and the cookie `mq_moderator` works without configuration.
- One Vercel project: one preview per pull request, one set of environment variables, one Sentry project for the errors of the browser and the server.
- The API has a clean boundary. It could move to a service of its own with a new host around the same package.
- The API runs in the serverless functions of Vercel: it has cold starts and cannot hold long connections (see [0009](0009-polling-for-live-updates.md)).
- The package does not know Sentry either: the app gives it a `reportError` function, and must send the events before Vercel freezes the function (`after(() => flush(2000))`), because Sentry wraps route handlers only in webpack builds.
