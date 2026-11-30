import {
  getNextActiveId,
  type QueueUiAction,
  type QueueUiState,
  queueReducer,
} from './queue-reducer';

const IDS = ['a', 'b', 'c', 'd', 'e'];

function state(activeId: string | null, selected: string[] = []): QueueUiState {
  return { activeId, selectedIds: new Set(selected) };
}

type Row = {
  name: string;
  state: QueueUiState;
  action: QueueUiAction;
  activeId: string | null;
  selected: string[];
};

function expectState(result: QueueUiState, activeId: string | null, selected: string[]) {
  expect(result.activeId).toBe(activeId);
  expect(result.selectedIds).toEqual(new Set(selected));
}

describe('queueReducer', () => {
  describe('itemsChanged', () => {
    const rows: Row[] = [
      {
        name: 'keeps the active id while it is still loaded',
        state: state('c'),
        action: { type: 'itemsChanged', ids: ['a', 'c', 'e'], previousIds: IDS },
        activeId: 'c',
        selected: [],
      },
      {
        name: 'takes the item now at the old index of an active id that is gone',
        state: state('c'),
        action: { type: 'itemsChanged', ids: ['a', 'b', 'd', 'e'], previousIds: IDS },
        activeId: 'd',
        selected: [],
      },
      {
        name: 'takes the last item when the active one was the last and is gone',
        state: state('e'),
        action: { type: 'itemsChanged', ids: ['a', 'b', 'c', 'd'], previousIds: IDS },
        activeId: 'd',
        selected: [],
      },
      {
        name: 'makes the first item active when no item is active',
        state: state(null),
        action: { type: 'itemsChanged', ids: ['a', 'b'], previousIds: [] },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'keeps an active id that was never loaded (a link to an item)',
        state: state('x'),
        action: { type: 'itemsChanged', ids: ['a', 'b'], previousIds: [] },
        activeId: 'x',
        selected: [],
      },
      {
        name: 'leaves no item active when the list becomes empty',
        state: state('c'),
        action: { type: 'itemsChanged', ids: [], previousIds: IDS },
        activeId: null,
        selected: [],
      },
      {
        name: 'leaves no item active for an empty list',
        state: state(null),
        action: { type: 'itemsChanged', ids: [], previousIds: [] },
        activeId: null,
        selected: [],
      },
      {
        name: 'drops the selected ids that are no longer loaded',
        state: state('a', ['b', 'd']),
        action: { type: 'itemsChanged', ids: ['a', 'b', 'c'], previousIds: IDS },
        activeId: 'a',
        selected: ['b'],
      },
    ];

    it.each(rows)('$name', ({ state: before, action, activeId, selected }) => {
      expectState(queueReducer(before, action), activeId, selected);
    });
  });

  describe('move', () => {
    const rows: Row[] = [
      {
        name: 'goes to the next item and keeps the selection',
        state: state('b', ['d']),
        action: { type: 'move', delta: 1, ids: IDS },
        activeId: 'c',
        selected: ['d'],
      },
      {
        name: 'goes to the previous item',
        state: state('b'),
        action: { type: 'move', delta: -1, ids: IDS },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'stops at the last item',
        state: state('e'),
        action: { type: 'move', delta: 1, ids: IDS },
        activeId: 'e',
        selected: [],
      },
      {
        name: 'stops at the first item',
        state: state('a'),
        action: { type: 'move', delta: -1, ids: IDS },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'goes to the first item forward when no item is active',
        state: state(null),
        action: { type: 'move', delta: 1, ids: IDS },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'goes to the first item back when no item is active',
        state: state(null),
        action: { type: 'move', delta: -1, ids: IDS },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'goes to the first item when the active one is not loaded',
        state: state('x'),
        action: { type: 'move', delta: 1, ids: IDS },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'does nothing for an empty list',
        state: state(null),
        action: { type: 'move', delta: 1, ids: [] },
        activeId: null,
        selected: [],
      },
    ];

    it.each(rows)('$name', ({ state: before, action, activeId, selected }) => {
      expectState(queueReducer(before, action), activeId, selected);
    });
  });

  describe('moveTo', () => {
    const rows: Row[] = [
      {
        name: 'goes to the first item',
        state: state('c', ['b']),
        action: { type: 'moveTo', position: 'first', ids: IDS },
        activeId: 'a',
        selected: ['b'],
      },
      {
        name: 'goes to the last item',
        state: state('c'),
        action: { type: 'moveTo', position: 'last', ids: IDS },
        activeId: 'e',
        selected: [],
      },
      {
        name: 'leaves no item active for an empty list',
        state: state('c'),
        action: { type: 'moveTo', position: 'first', ids: [] },
        activeId: null,
        selected: [],
      },
    ];

    it.each(rows)('$name', ({ state: before, action, activeId, selected }) => {
      expectState(queueReducer(before, action), activeId, selected);
    });
  });

  describe('selection', () => {
    const rows: Row[] = [
      {
        name: 'activate makes the item active and keeps the selection',
        state: state('a', ['b']),
        action: { type: 'activate', id: 'd' },
        activeId: 'd',
        selected: ['b'],
      },
      {
        name: 'toggleSelect selects an item',
        state: state('a', ['b']),
        action: { type: 'toggleSelect', id: 'c', limit: 2 },
        activeId: 'a',
        selected: ['b', 'c'],
      },
      {
        name: 'toggleSelect deselects a selected item',
        state: state('a', ['b', 'c']),
        action: { type: 'toggleSelect', id: 'b', limit: 2 },
        activeId: 'a',
        selected: ['c'],
      },
      {
        name: 'toggleSelect selects no item beyond the limit',
        state: state('a', ['b', 'c']),
        action: { type: 'toggleSelect', id: 'd', limit: 2 },
        activeId: 'a',
        selected: ['b', 'c'],
      },
      {
        name: 'selectAll selects the first ids up to the limit, in place of the selection',
        state: state('a', ['e']),
        action: { type: 'selectAll', ids: IDS, limit: 3 },
        activeId: 'a',
        selected: ['a', 'b', 'c'],
      },
      {
        name: 'selectAll selects every id below the limit',
        state: state('a'),
        action: { type: 'selectAll', ids: IDS, limit: 10 },
        activeId: 'a',
        selected: ['a', 'b', 'c', 'd', 'e'],
      },
      {
        name: 'selectAll clears the selection when the first ids up to the limit are selected',
        state: state('a', ['a', 'b', 'c', 'e']),
        action: { type: 'selectAll', ids: IDS, limit: 3 },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'selectAll selects nothing for an empty list',
        state: state(null),
        action: { type: 'selectAll', ids: [], limit: 3 },
        activeId: null,
        selected: [],
      },
      {
        name: 'clearSelection clears the selection and keeps the active item',
        state: state('b', ['a', 'c']),
        action: { type: 'clearSelection' },
        activeId: 'b',
        selected: [],
      },
    ];

    it.each(rows)('$name', ({ state: before, action, activeId, selected }) => {
      expectState(queueReducer(before, action), activeId, selected);
    });
  });

  describe('removeItems and restoreItems', () => {
    const rows: Row[] = [
      {
        name: 'removeItems makes the next item active and drops the removed ids from the selection',
        state: state('b', ['b', 'c', 'e']),
        action: { type: 'removeItems', removedIds: ['b', 'c'], ids: IDS },
        activeId: 'd',
        selected: ['e'],
      },
      {
        name: 'removeItems keeps an active item that stays',
        state: state('a', ['c']),
        action: { type: 'removeItems', removedIds: ['c'], ids: IDS },
        activeId: 'a',
        selected: [],
      },
      {
        name: 'restoreItems makes the first restored item active and keeps the selection',
        state: state('c', ['a']),
        action: { type: 'restoreItems', restoredIds: ['x', 'y'] },
        activeId: 'x',
        selected: ['a'],
      },
      {
        name: 'restoreItems keeps the active item when nothing is restored',
        state: state('c'),
        action: { type: 'restoreItems', restoredIds: [] },
        activeId: 'c',
        selected: [],
      },
    ];

    it.each(rows)('$name', ({ state: before, action, activeId, selected }) => {
      expectState(queueReducer(before, action), activeId, selected);
    });
  });
});

describe('getNextActiveId', () => {
  const rows: {
    name: string;
    ids: string[];
    removed: string[];
    activeId: string | null;
    next: string | null;
  }[] = [
    { name: 'takes the next item', ids: IDS, removed: ['b'], activeId: 'b', next: 'c' },
    {
      name: 'skips a removed block with the active item in the middle',
      ids: IDS,
      removed: ['b', 'c', 'd'],
      activeId: 'c',
      next: 'e',
    },
    {
      name: 'skips removed items that are not next to each other',
      ids: IDS,
      removed: ['b', 'c', 'e'],
      activeId: 'b',
      next: 'd',
    },
    {
      name: 'takes the nearest item before when none is left after',
      ids: IDS,
      removed: ['b', 'd', 'e'],
      activeId: 'd',
      next: 'c',
    },
    {
      name: 'takes the previous item for the last one',
      ids: IDS,
      removed: ['e'],
      activeId: 'e',
      next: 'd',
    },
    {
      name: 'gives null when every item is removed',
      ids: IDS,
      removed: IDS,
      activeId: 'c',
      next: null,
    },
    { name: 'gives null for the only item', ids: ['a'], removed: ['a'], activeId: 'a', next: null },
    {
      name: 'keeps an active item that is not removed',
      ids: IDS,
      removed: ['c'],
      activeId: 'a',
      next: 'a',
    },
    {
      name: 'keeps null when no item is active',
      ids: IDS,
      removed: ['b'],
      activeId: null,
      next: null,
    },
    {
      name: 'takes the first item left when the removed active item is not loaded',
      ids: IDS,
      removed: ['x', 'a'],
      activeId: 'x',
      next: 'b',
    },
    { name: 'gives null for an empty list', ids: [], removed: ['x'], activeId: 'x', next: null },
  ];

  it.each(rows)('$name', ({ ids, removed, activeId, next }) => {
    expect(getNextActiveId(ids, new Set(removed), activeId)).toBe(next);
  });
});
