# 0003. Schema-first SDL with GraphQL Codegen

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

The API and the app must agree on every type: the resolvers return Prisma models, the components read the results of the operations. A type that is written twice by hand can differ between the two sides, and the error then shows only at run time.

We considered these options:

- Code-first with Pothos: the schema is built from TypeScript, so the types are right by construction. It works well, but the schema is spread over builder calls.
- Schema-first: the schema is written as SDL, and a generator makes the TypeScript types from it.

## Decision

Schema-first. The SDL is in `packages/api/src/schema/*.graphql.ts`. GraphQL Codegen (`codegen.ts`) generates two outputs:

- The client preset in `apps/web/src/gql/`: `graphql()` returns a typed document for each query, mutation and fragment of the app.
- `typescript-resolvers` in `packages/api/src/generated/resolvers-types.ts`, with the Prisma models as mappers, so a resolver gets and returns the database types.

SDL is easier to review in a pull request, and it documents the API as it is.

## Consequences

- The types flow from the database to the components: a field that a document asks for and the schema does not have fails `pnpm typecheck`.
- `pnpm generate` runs on `postinstall`, and `pnpm dev` runs codegen in watch mode, so the generated files are not in git.
- A change to the API touches two places: the SDL and the resolver. The generated types then show what is missing.
- Some types need mappers of their own in `codegen.ts`, for example the connection types, whose parent carries the filter so that `totalCount` runs only when a query asks for it.
