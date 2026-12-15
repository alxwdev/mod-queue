# 0001. A pnpm workspaces monorepo without a task runner

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

ModQueue has three parts: a Next.js app, a GraphQL API, and the code that both use (Zod schemas, constants, message templates). The parts change together: one task often takes a new field from the Prisma schema through the SDL to a component.

We considered these options:

- Separate repositories: each part needs published packages and versions, and the types of the app and the API can drift apart.
- Turborepo: it caches and orders the builds of many packages. Three packages give it little to cache.
- Nx: the same, plus generators and a project configuration of its own, which is heavy for this size.
- pnpm workspaces alone: one repository, one install, packages linked by name.

## Decision

One repository with pnpm workspaces: `apps/web`, `packages/api` and `packages/shared`. No Turborepo, no Nx.

The internal packages have no build step. They export their TypeScript sources (`"exports": { ".": "./src/index.ts" }`), and Next.js compiles them through `transpilePackages` in `apps/web/next.config.ts`. The root scripts run the packages with `pnpm -r` and `pnpm --filter`.

## Consequences

- One install, one lockfile and one CI workflow. `pnpm typecheck` checks a change to a shared type in every package at once.
- There is no `dist/` to rebuild: Next.js, Jest (`@swc/jest`) and `tsx` read the sources directly.
- ESLint keeps the boundary that separate repositories would give: only `apps/web/src/server/**` and `apps/web/src/app/api/**` may import `@modqueue/api`.
- A package cannot be published or used outside a TypeScript tool chain as it is: it would need a build step first.
- `pnpm check` runs every step in every package, without a cache. If the repository grows to many packages, a task runner becomes worth its cost.
