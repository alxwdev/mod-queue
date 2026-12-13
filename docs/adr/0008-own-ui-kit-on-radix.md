# 0008. Our own UI kit on Radix primitives and Tailwind tokens

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

The app needs dialogs, sheets, menus, toasts, tooltips, radio groups and switches, each with full keyboard support and the right ARIA. The console has a dense look of its own ([`docs/design-tokens.md`](../design-tokens.md)), and a dark theme should need no change in the components (N2).

We considered these options:

- shadcn/ui, copied into the repo: more code than this app needs, and its styling conventions instead of ours.
- MUI: heavy, and hard to give a look of its own.
- Our own components on Radix primitives.

## Decision

The components in `apps/web/src/components/ui/` are our own. Radix primitives (the `radix-ui` package) give the behaviour: focus trapping, `Esc`, the roles and the states. Tailwind CSS 4 utilities with semantic token names (`bg-surface`, `text-fg-muted`) give the look; the tokens are CSS variables in `globals.css`. `cva` defines the variants, and `cn()` merges the classes.

## Consequences

- Accessible behaviour comes from Radix, and the look comes from our tokens. The API of each component is small and ours.
- A dark theme is only a second set of token values. It is not built yet (N2 in the [backlog](../plan/backlog.md)).
- The focus ring is one global `:focus-visible` rule with `outline`, so it also works in forced colors.
- We own the components and their tests (each has a test file, with jest-axe).
- Some Radix behaviour needs care in the app and in the tests: Radix hides the rest of the page while a dialog is open, moves the focus in a timeout, and lets the pointer into a new toast a moment later. `.claude/NOTES.md` records these cases for the agent.
- The stacking order is ours to keep: sheets 20, toasts 30, dialogs 40, menus and tooltips 50.
