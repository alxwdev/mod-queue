import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { type ComponentProps, createRef } from 'react';
import { buildQueuePage } from '@/test/fixtures/queue';
import { QueueList, type QueueListHandle } from './queue-list';

type QueueListProps = ComponentProps<typeof QueueList>;

function buildItems(count: number) {
  return buildQueuePage(count).edges.map((edge) => edge.node);
}

function renderList(overrides: Partial<QueueListProps> = {}) {
  const items = overrides.items ?? buildItems(100);
  const props: QueueListProps = {
    items,
    totalCount: items.length,
    activeId: null,
    selectedIds: new Set(),
    hasNextPage: false,
    loadMoreFailed: false,
    onLoadMore: jest.fn(),
    onActivate: jest.fn(),
    onFocusRow: jest.fn(),
    onToggleSelect: jest.fn(),
    onMove: jest.fn(),
    onMoveTo: jest.fn(),
    onOpen: jest.fn(),
    ...overrides,
  };
  return { ...render(<QueueList {...props} />), props };
}

function tabStops() {
  return screen.getAllByRole('option').filter((option) => option.tabIndex === 0);
}

describe('QueueList', () => {
  afterEach(() => jest.restoreAllMocks());

  it('renders at most 40 rows of 10,000 items', () => {
    renderList({ items: buildItems(10_000), totalCount: 10_512, hasNextPage: true });

    const options = screen.getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    expect(options.length).toBeLessThanOrEqual(40);
  });

  it('is a multiselectable listbox whose options give their position in the whole queue', () => {
    const items = buildItems(100);
    renderList({ items, totalCount: 10_512, selectedIds: new Set([items[1]!.id]) });

    expect(screen.getByRole('listbox', { name: 'Report queue' })).toHaveAttribute(
      'aria-multiselectable',
      'true',
    );
    const [first, second] = screen.getAllByRole('option');
    expect(first).toHaveAttribute('id', 'queue-row-content-00001');
    expect(first).toHaveAttribute('aria-posinset', '1');
    expect(first).toHaveAttribute('aria-setsize', '10512');
    expect(first).toHaveAttribute('aria-selected', 'false');
    expect(second).toHaveAttribute('aria-posinset', '2');
    expect(second).toHaveAttribute('aria-selected', 'true');
  });

  it('makes the first row the only tab stop when no row is active', () => {
    renderList();

    expect(tabStops()).toEqual([screen.getAllByRole('option')[0]]);
  });

  it('makes the active row the only tab stop', () => {
    const items = buildItems(100);
    renderList({ items, activeId: items[2]!.id });

    expect(tabStops().map((option) => option.id)).toEqual(['queue-row-content-00003']);
  });

  it('keeps the active row rendered when it is far from the visible rows', () => {
    const items = buildItems(10_000);
    renderList({ items, activeId: items[4999]!.id });

    expect(tabStops().map((option) => option.id)).toEqual(['queue-row-content-05000']);
    expect(screen.getAllByRole('option').length).toBeLessThanOrEqual(40);
  });

  it('loads more when the last loaded items render', () => {
    const { props } = renderList({ items: buildItems(10), totalCount: 120, hasNextPage: true });

    expect(props.onLoadMore).toHaveBeenCalled();
    expect(screen.getByText('Loading more reports')).toBeInTheDocument();
  });

  it('does not load the same items again when only onLoadMore changes', () => {
    const { props, rerender } = renderList({
      items: buildItems(10),
      totalCount: 120,
      hasNextPage: true,
    });
    expect(props.onLoadMore).toHaveBeenCalledTimes(1);

    // useQueue gives a new loadMore when a page load ends, also a failed one.
    const nextOnLoadMore = jest.fn();
    rerender(<QueueList {...props} onLoadMore={nextOnLoadMore} />);

    expect(nextOnLoadMore).not.toHaveBeenCalled();
  });

  it('loads more again when the loaded items change', () => {
    const { props, rerender } = renderList({
      items: buildItems(10),
      totalCount: 120,
      hasNextPage: true,
    });
    expect(props.onLoadMore).toHaveBeenCalledTimes(1);

    rerender(<QueueList {...props} items={buildItems(12)} />);

    expect(props.onLoadMore).toHaveBeenCalledTimes(2);
  });

  // jsdom gives the list 600 px: rows 0–8 are visible, and the overscan of 8 renders up to row 16.
  it('loads more when the last rendered row is one of the last 10 loaded items', () => {
    const { props } = renderList({ items: buildItems(26), totalCount: 120, hasNextPage: true });

    expect(props.onLoadMore).toHaveBeenCalled();
  });

  it('does not load more while the last rendered row is 11 items from the end', () => {
    const { props } = renderList({ items: buildItems(27), totalCount: 120, hasNextPage: true });

    expect(props.onLoadMore).not.toHaveBeenCalled();
  });

  it('does not load more while the end of the loaded items is far away', () => {
    const { props } = renderList({ items: buildItems(100), totalCount: 120, hasNextPage: true });

    expect(props.onLoadMore).not.toHaveBeenCalled();
  });

  it('updates the ages every minute', () => {
    // Item 1 of the fixtures is reported at 2026-11-01T00:01:00Z.
    jest.useFakeTimers({ now: Date.parse('2026-11-01T00:01:30.000Z') });
    try {
      renderList({ items: buildItems(1) });
      expect(screen.getByRole('option')).toHaveTextContent('just now');

      act(() => jest.advanceTimersByTime(60_000));

      expect(screen.getByRole('option')).toHaveTextContent('1 min');
    } finally {
      jest.useRealTimers();
    }
  });

  it('gives the rows the phone height below md and positions them again', () => {
    let isPhone = false;
    const listeners = new Set<() => void>();
    jest.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          get matches() {
            return isPhone;
          },
          media: query,
          addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
          removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
        }) as unknown as MediaQueryList,
    );
    renderList();
    const second = () => screen.getAllByRole('option')[1]!;
    expect(second()).toHaveStyle({ minHeight: '72px', transform: 'translateY(72px)' });

    act(() => {
      isPhone = true;
      for (const listener of listeners) listener();
    });

    expect(second()).toHaveStyle({ minHeight: '88px', transform: 'translateY(88px)' });
  });

  // The screen tests (queue-screen.keyboard.test.tsx) check the moves; here, the focused row.
  it('toggles and opens the focused row, also when another item is active', async () => {
    const user = userEvent.setup();
    const items = buildItems(10);
    // A link to an item that is not loaded keeps it active; the first row is then the tab stop.
    const { props } = renderList({ items, activeId: 'content-09999' });

    await user.tab();
    await user.keyboard(' ');
    await user.keyboard('{Enter}');

    expect(screen.getAllByRole('option')[0]).toHaveFocus();
    expect(props.onToggleSelect).toHaveBeenCalledWith('content-00001');
    expect(props.onOpen).toHaveBeenCalledWith('content-00001');
  });

  it('reports a row that gets the focus while another item is active, and not the active row', async () => {
    const user = userEvent.setup();
    const items = buildItems(10);
    const { props, rerender } = renderList({ items, activeId: 'content-09999' });

    await user.tab();

    expect(props.onFocusRow).toHaveBeenCalledWith('content-00001');
    act(() => screen.getAllByRole('option')[0]!.blur());
    jest.mocked(props.onFocusRow).mockClear();
    rerender(<QueueList {...props} activeId="content-00001" />);
    await user.tab();
    expect(screen.getAllByRole('option')[0]).toHaveFocus();
    expect(props.onFocusRow).not.toHaveBeenCalled();
  });

  it.each(['ArrowDown', 'ArrowUp', 'Home', 'End', ' ', 'Enter'])(
    'keeps the browser from scrolling the list on %p',
    (key) => {
      renderList();

      // fireEvent returns false when a handler prevents the default.
      expect(fireEvent.keyDown(screen.getAllByRole('option')[0]!, { key })).toBe(false);
    },
  );

  it('leaves the other keys to the browser', () => {
    renderList();

    expect(fireEvent.keyDown(screen.getAllByRole('option')[0]!, { key: 'Tab' })).toBe(true);
  });

  it('ignores the listbox keys with a modifier', async () => {
    const user = userEvent.setup();
    const { props } = renderList();
    await user.tab();

    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await user.keyboard('{Control>}{End}{/Control}');
    await user.keyboard('{Alt>}{Enter}{/Alt}');
    await user.keyboard('{Meta>}{ArrowUp}{/Meta}');

    expect(props.onMove).not.toHaveBeenCalled();
    expect(props.onMoveTo).not.toHaveBeenCalled();
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it('does not load more without a next page', () => {
    const { props } = renderList({ items: buildItems(20) });

    expect(props.onLoadMore).not.toHaveBeenCalled();
    expect(screen.queryByText('Loading more reports')).not.toBeInTheDocument();
  });

  describe('scrolled through its ref', () => {
    // jsdom does not scroll: scrollTo sets the offset and sends the scroll event, as a browser does.
    // The virtualizer limits the offset to scrollHeight - clientHeight, and jsdom's scrollHeight is
    // 0: give the content a height.
    beforeEach(() => {
      jest.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(10_000_000);
      jest.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (
        this: Element,
        options?: ScrollToOptions | number,
      ) {
        const top = typeof options === 'object' ? (options.top ?? 0) : 0;
        Object.defineProperty(this, 'scrollTop', { configurable: true, value: top });
        this.dispatchEvent(new Event('scroll'));
      });
    });

    it('shows the row at the index and loads more near the end', () => {
      const ref = createRef<QueueListHandle>();
      const { props } = renderList({ ref, totalCount: 120, hasNextPage: true });
      expect(screen.queryByText('Post 95')).not.toBeInTheDocument();

      act(() => ref.current!.scrollToIndex(94));

      expect(screen.getByText('Post 95')).toBeInTheDocument();
      expect(props.onLoadMore).toHaveBeenCalled();
    });

    it('renders at most 40 rows in the middle of 10,000 items', () => {
      // In the middle, the overscan renders rows above and below the visible ones.
      const ref = createRef<QueueListHandle>();
      renderList({ ref, items: buildItems(10_000), totalCount: 10_000 });

      act(() => ref.current!.scrollToIndex(5000, { align: 'center' }));

      expect(screen.getByText('Post 5001')).toBeInTheDocument();
      expect(screen.getAllByRole('option').length).toBeLessThanOrEqual(40);
    });
  });

  it('shows Retry instead of loading more after a failed page', async () => {
    const user = userEvent.setup();
    const { props } = renderList({
      items: buildItems(10),
      totalCount: 120,
      hasNextPage: true,
      loadMoreFailed: true,
    });

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load more reports.");
    expect(props.onLoadMore).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(props.onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('has no axe violations', async () => {
    const items = buildItems(100);
    const { container } = renderList({
      items,
      totalCount: 120,
      hasNextPage: true,
      activeId: items[0]!.id,
      selectedIds: new Set([items[1]!.id]),
    });

    expect(await axe(container)).toHaveNoViolations();
  });
});
