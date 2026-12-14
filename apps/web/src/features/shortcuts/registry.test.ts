import { getAriaKeyShortcuts, SHORTCUTS } from './registry';

// The rows of the keyboard table in docs/plan/architecture.md, with the `KeyboardEvent.key` values
// of their keys. `singleKey` is the column "Turned off by single-key shortcuts: off". The row j / k
// has two entries, so that each key has its own handler (owner's choice in 7.4).
const KEYBOARD_TABLE = [
  { row: 'j / k', keys: ['j', 'k'], singleKey: true, entries: 2 },
  {
    row: '↓ / ↑, Home / End',
    keys: ['ArrowDown', 'ArrowUp', 'Home', 'End'],
    singleKey: false,
    entries: 1,
  },
  { row: 'x', keys: ['x'], singleKey: true, entries: 1 },
  { row: 'Space', keys: [' '], singleKey: false, entries: 1 },
  { row: 'a', keys: ['a'], singleKey: true, entries: 1 },
  { row: 'r', keys: ['r'], singleKey: true, entries: 1 },
  { row: 'b', keys: ['b'], singleKey: true, entries: 1 },
  { row: 'z', keys: ['z'], singleKey: true, entries: 1 },
  { row: 'Enter', keys: ['Enter'], singleKey: false, entries: 1 },
  { row: 'Esc', keys: ['Escape'], singleKey: false, entries: 1 },
  { row: '?', keys: ['?'], singleKey: true, entries: 1 },
  { row: 'Ctrl/⌘ + Enter', keys: ['Control+Enter', 'Meta+Enter'], singleKey: false, entries: 1 },
  { row: 'Ctrl/⌘ + Z', keys: ['Control+z', 'Meta+z'], singleKey: false, entries: 1 },
];

describe('SHORTCUTS', () => {
  it.each(KEYBOARD_TABLE)(
    'has the entries of the row $row of the keyboard table',
    ({ keys, singleKey, entries }) => {
      const rowEntries = SHORTCUTS.filter((shortcut) =>
        shortcut.keys.some((key) => keys.includes(key)),
      );

      expect(rowEntries).toHaveLength(entries);
      expect(rowEntries.flatMap((shortcut) => shortcut.keys).sort()).toEqual([...keys].sort());
      for (const shortcut of rowEntries) expect(shortcut.singleKey).toBe(singleKey);
    },
  );

  it('has no key that the keyboard table does not list', () => {
    const tableKeys = KEYBOARD_TABLE.flatMap((row) => row.keys);

    expect(SHORTCUTS.flatMap((shortcut) => shortcut.keys).sort()).toEqual(tableKeys.sort());
  });

  it('has no duplicate keys or ids', () => {
    const keys = SHORTCUTS.flatMap((shortcut) => shortcut.keys);
    const ids = SHORTCUTS.map((shortcut) => shortcut.id);

    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('getAriaKeyShortcuts', () => {
  it.each([
    ['approve', 'A'],
    ['listToggleSelect', 'Space'],
    // WAI-ARIA names the key that types the character, so `?` is Shift + `/` (US layout).
    ['help', 'Shift+/'],
    ['escape', 'Escape'],
    ['listNavigation', 'ArrowDown ArrowUp Home End'],
    ['submit', 'Control+Enter Meta+Enter'],
  ] as const)('writes the keys of %s as %s', (id, value) => {
    expect(getAriaKeyShortcuts(id)).toBe(value);
  });
});
