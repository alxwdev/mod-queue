# 0005. The console data is loaded in the browser

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

ModQueue is an internal tool. Its data depends on the acting moderator and changes all the time. The first paint still matters: Largest Contentful Paint (LCP) is one of the quality gates.

We considered these options:

- Server rendering of every query from day 1: the first queue page comes with the HTML. It needs the Apollo integration for the App Router, streaming and a cache that hydrates on the client: more moving parts on the critical path of the project.
- Static shells from the server, and the data from the browser.

## Decision

Pages and layouts are server components. They render the shell (header, navigation, page title) and skeletons of a fixed size. The client screens load their data with Apollo Client in the browser (`cache-and-network`).

Lighthouse CI guards LCP on every pull request. The upgrade path, if the gate fails, is N3 in the [backlog](../plan/backlog.md): streaming SSR of the first queue page with `PreloadQuery`.

## Consequences

- Simple and reliable: one way to load data, the same in every screen.
- The skeletons have the size of the content that they wait for, so nothing moves when the data arrives: CLS is 0 in every Lighthouse run.
- On desktop, LCP on production is 795–987 ms, and the CI gate passes, so N3 is not built.
- On mobile, under simulated slow 4G and a 4× CPU slowdown, LCP is 3.5–4.2 s and performance 0.72–0.85: the data waits for the JavaScript. N3 and less first-load JavaScript (N16) are the next steps ([`docs/quality.md`](../quality.md)).
- The screens need loading, error and empty states of their own, which the tests cover.
