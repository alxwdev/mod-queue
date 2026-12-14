# 0007. Keyboard model: a listbox, one shortcut registry, focus rules in a reducer

- Status: Accepted
- Decided: 2026-11-13 ([decisions.md](../plan/decisions.md))
- Written: 2026-12-08, after the release; it also records what the implementation showed.

## Context

Every action in the queue has a key, and the flow must work the same with a screen reader. The list is virtualized, so most rows are not in the DOM. After each action, the focus must go to a defined place. Single-key shortcuts can conflict with speech input and screen readers, so WCAG 2.1.4 asks for a way to turn them off.

We considered these options:

- `role="grid"`: cells and two-dimensional navigation, which the queue does not need. It is more complex and gives nothing here.
- A hotkeys library: less control over when a key is ignored (form fields, open dialogs, modifiers, keyboard layouts).
- An ARIA listbox with our own small hook.

## Decision

- The queue is an ARIA listbox (`aria-multiselectable`) with a roving tabindex. Each row tells its position in the whole queue (`aria-posinset`, `aria-setsize`).
- `SHORTCUTS` in `features/shortcuts/registry.ts` is the one source of the shortcuts: `useHotkeys` handles them, the help dialog lists them, and the buttons name them in `aria-keyshortcuts`.
- One global `useHotkeys` hook decides which keys to ignore.
- The focus rules are in the pure `queueReducer`: it decides which item is active after a move, an action, an undo and a change of the list (the next item after an action, the first restored item after an undo). The focus follows the active item.
- A setting turns the single-key shortcuts off; the standard keys and the buttons stay.

## Consequences

- Screen readers read the queue as a list of options, with the position of each row.
- The help dialog, the buttons and the handlers cannot drift apart.
- The focus rules are tested without a browser.
- With virtualization, a row must render before it can take the focus: `focusRow` focuses it on the next animation frame, and tests must wait for it.
- Our own hook must handle keyboard layouts: a letter that is not Latin matches by `event.code`, so the shortcuts work with a Ukrainian layout (fixed in task 12.1).
- In browse mode, NVDA keeps single letters for itself, and so does the scan mode of Narrator; the help dialog tells their users to pass a key through with NVDA + Space or Narrator + Space.
