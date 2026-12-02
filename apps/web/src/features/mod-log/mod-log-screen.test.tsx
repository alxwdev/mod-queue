import { useApolloClient } from '@apollo/client/react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { graphql, HttpResponse } from 'msw';
import type { ModLogQuery, ModLogQueryVariables } from '@/gql/graphql';
import { formatDateTime } from '@/lib/format/date';
import {
  buildModLogAction,
  buildModLogPage,
  type ModLogActionData,
  toModLogPage,
} from '@/test/fixtures/mod-log';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ModLogScreen } from './mod-log-screen';

// Jest runs no App Router; the mock reads the address at each render, so a test calls rerender()
// after a URL change (see use-url-state.test.tsx). A test can hold an older search: Next.js applies
// a change of the address in a transition, so a render can be behind it.
let mockHeldSearch: string | null = null;
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mockHeldSearch ?? window.location.search),
}));

const api = graphql.link('/api/graphql');

const DEBOUNCE_MS = 300;

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};

/** Records each `ModLog` request; the handlers of the test, else the default ones, answer it. */
function recordRequests() {
  const requests: ModLogQueryVariables[] = [];
  // A resolver that returns nothing passes the request on.
  server.use(
    api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) => {
      requests.push(variables);
    }),
  );
  return requests;
}

/** Holds the `ModLog` requests that `matches` picks until `release()`. */
function hold(matches: (variables: ModLogQueryVariables) => boolean = () => true) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    api.query<ModLogQuery, ModLogQueryVariables>('ModLog', async ({ variables }) => {
      if (matches(variables)) await held;
    }),
  );
  return { release };
}

/** Serves exactly these actions, whatever the filters are. */
function serveActions(actions: readonly ModLogActionData[]) {
  server.use(
    api.query<ModLogQuery, ModLogQueryVariables>('ModLog', () =>
      HttpResponse.json({ data: { modLog: toModLogPage(actions) } }),
    ),
  );
}

/** Serves a log of 120 actions, and of 2 with a filter. */
function serveFilteredLog() {
  server.use(
    api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) => {
      const { first, after = null, filter } = variables;
      const isFiltered =
        Boolean(filter.search) || Boolean(filter.types?.length) || Boolean(filter.from);
      return HttpResponse.json({
        data: { modLog: buildModLogPage(first, { after, totalCount: isFiltered ? 2 : 120 }) },
      });
    }),
  );
}

function view(route = '/log') {
  const user = userEvent.setup();
  const { rerender } = renderWithProviders(<ModLogScreen />, { route });
  return { user, rerender: () => rerender(<ModLogScreen />) };
}

/** Renders the screen and waits for its actions. */
async function renderScreen(route?: string) {
  const result = view(route);
  await screen.findByRole('table');
  return result;
}

// jsdom applies no CSS, so both renderers are in the accessibility tree.
function table() {
  return screen.getByRole('table', { name: 'Moderator actions, newest first' });
}

function cardList() {
  return screen.getByRole('list', { name: 'Moderator actions, newest first' });
}

function rows() {
  return within(table()).getAllByRole('row').slice(1);
}

function cards() {
  return within(cardList()).getAllByRole('listitem');
}

/** The cells of a table row by the header of their column. */
function cellsOf(row: HTMLElement) {
  const headers = within(table())
    .getAllByRole('columnheader')
    .map((header) => header.textContent);
  const cells = within(row).getAllByRole('cell');
  return Object.fromEntries(headers.map((header, index) => [header, cells[index]!]));
}

/** The terms of a card with their descriptions. */
function termsOf(card: HTMLElement) {
  const terms = within(card).getAllByRole('term');
  const definitions = within(card).getAllByRole('definition');
  return Object.fromEntries(terms.map((term, index) => [term.textContent, definitions[index]!]));
}

function searchBox() {
  return screen.getByRole('searchbox', { name: 'Search' });
}

function moderatorSelect() {
  return screen.getByRole('combobox', { name: 'Moderator' });
}

/** The live regions (status and alert) whose text has `text`. */
function liveRegionsWith(text: string) {
  return [
    ...screen.queryAllByRole('status', { hidden: true }),
    ...screen.queryAllByRole('alert', { hidden: true }),
  ].filter((region) => region.textContent.includes(text));
}

function moreButton() {
  return screen.getByRole('button', { name: /^Load \d+ more/ });
}

/** Waits until the address has this search, then renders the screen with it. */
async function followAddress(search: string, rerender: () => void) {
  await waitFor(() => expect(window.location.search).toBe(search));
  rerender();
}

/** Runs `actions` with a stopped clock; the clock runs again after it. */
async function withStoppedClock(
  actions: (user: ReturnType<typeof userEvent.setup>) => Promise<void>,
) {
  jest.useFakeTimers();
  try {
    await actions(userEvent.setup({ delay: null }));
  } finally {
    jest.useRealTimers();
  }
}

afterEach(() => {
  mockHeldSearch = null;
  window.history.replaceState(null, '', '/');
});

describe('ModLogScreen: the actions', () => {
  it('shows each column of an action in the table', async () => {
    const createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    serveActions([
      buildModLogAction(1, {
        type: 'REMOVE',
        createdAt,
        reasonTitle: 'Self-promotion',
        moderator: { __typename: 'Moderator', id: 'm2', username: 'mod_birch' },
        author: { __typename: 'Author', id: 'a7', username: 'quiet_otter' },
      }),
    ]);
    await renderScreen();

    const cells = cellsOf(rows()[0]!);
    expect(Object.keys(cells)).toEqual([
      'When',
      'Moderator',
      'Action',
      'Content',
      'Author',
      'Reason',
      'Status',
    ]);
    const time = within(cells.When!).getByRole('time');
    expect(time).toHaveAttribute('datetime', createdAt);
    expect(within(time).getByText('2 h ago')).toBeInTheDocument();
    expect(within(time).getByText(formatDateTime(createdAt))).toBeInTheDocument();
    // NVDA ran two blocks together ("2 h agoDec 1") when it read the table region (11.5).
    expect(time.innerHTML).toContain('2 h ago</span><br>');
    expect(cells.Moderator).toHaveTextContent('mod_birch');
    expect(cells.Action).toHaveTextContent('Removed');
    expect(within(cells.Content!).getByText('Post')).toBeInTheDocument();
    expect(within(cells.Content!).getByText('Post 1')).toBeInTheDocument();
    expect(cells.Author).toHaveTextContent('quiet_otter');
    expect(cells.Reason).toHaveTextContent('Self-promotion');
    expect(cells.Status).toBeEmptyDOMElement();
  });

  it('shows the text of a comment, which has no title', async () => {
    serveActions([buildModLogAction(2)]);
    await renderScreen();

    const { Content: content } = cellsOf(rows()[0]!);
    expect(within(content!).getByText('Comment')).toBeInTheDocument();
    expect(within(content!).getByText('The text of comment 2.')).toBeInTheDocument();
  });

  it('shows the Undone badge on an undone action only', async () => {
    serveActions([
      buildModLogAction(1, { undoneAt: '2026-11-30T12:01:00.000Z' }),
      buildModLogAction(2),
    ]);
    await renderScreen();

    expect(cellsOf(rows()[0]!).Status).toHaveTextContent('Undone');
    expect(cellsOf(rows()[1]!).Status).toBeEmptyDOMElement();
    expect(termsOf(cards()[0]!).Status).toHaveTextContent('Undone');
    expect(termsOf(cards()[1]!)).not.toHaveProperty('Status');
  });

  it('shows the same actions as cards, without the values that an action does not have', async () => {
    serveActions([
      buildModLogAction(1, { type: 'APPROVE', reasonTitle: null }),
      buildModLogAction(3, { type: 'BAN', reasonTitle: 'Harassment' }),
    ]);
    await renderScreen();

    expect(rows()).toHaveLength(2);
    expect(cards()).toHaveLength(2);
    expect(Object.keys(termsOf(cards()[0]!))).toEqual([
      'When',
      'Moderator',
      'Action',
      'Content',
      'Author',
    ]);
    const ban = termsOf(cards()[1]!);
    expect(ban.Action).toHaveTextContent('Banned');
    expect(ban.Reason).toHaveTextContent('Harassment');
    expect(within(ban.Content!).getByText('Post 3')).toBeInTheDocument();
    expect(cellsOf(rows()[0]!).Reason).toBeEmptyDOMElement();
  });

  it('lets the keyboard scroll the table', async () => {
    await renderScreen();

    const region = screen.getByRole('region', { name: 'Moderator actions, newest first' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(table());
  });

  it('keeps the ages true while the screen is open', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    try {
      const createdAt = new Date(Date.now() - 5 * 60_000).toISOString();
      serveActions([buildModLogAction(1, { createdAt })]);
      await renderScreen();
      expect(within(rows()[0]!).getByText('5 min ago')).toBeInTheDocument();

      act(() => jest.advanceTimersByTime(60_000));

      expect(within(rows()[0]!).getByText('6 min ago')).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('ModLogScreen: loading, empty and error states', () => {
  it('is busy and says so while the first page loads', async () => {
    const { release } = hold();
    view();

    expect(screen.getByText('Loading the mod log')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('mod-log-results')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    release();
    await screen.findByRole('table');
    expect(screen.getByTestId('mod-log-results')).toHaveAttribute('aria-busy', 'false');
    expect(screen.queryByText('Loading the mod log')).not.toBeInTheDocument();
  });

  it('loads the log again when an action or an undo drops it from the cache', async () => {
    serveActions([buildModLogAction(1)]);
    // What useModeration of the queue does, also from a toast that is still open on this screen.
    function DropLogButton() {
      const { cache } = useApolloClient();
      return (
        <button onClick={() => cache.evict({ id: 'ROOT_QUERY', fieldName: 'modLog' })}>Drop</button>
      );
    }
    renderWithProviders(
      <>
        <ModLogScreen />
        <DropLogButton />
      </>,
      { route: '/log' },
    );
    await screen.findByText('1 action');
    serveActions([buildModLogAction(1, { undoneAt: '2026-11-30T12:01:00.000Z' })]);
    const { release } = hold();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Drop' }));

    // The actions stay on screen until the new ones arrive.
    await waitFor(() =>
      expect(screen.getByTestId('mod-log-results')).toHaveAttribute('aria-busy', 'true'),
    );
    expect(rows()).toHaveLength(1);
    release();
    expect(await within(table()).findByText('Undone')).toBeInTheDocument();
  });

  it('tells the number of actions in a live region', async () => {
    serveActions([buildModLogAction(1)]);
    await renderScreen();

    expect(screen.getByText('1 action')).toHaveAttribute('role', 'status');
  });

  it('keeps the actions on screen, busy, while the ones of another filter load', async () => {
    serveFilteredLog();
    const { release } = hold(({ filter }) => Boolean(filter.types?.length));
    const { user, rerender } = await renderScreen();
    expect(screen.getByText('120 actions')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Action: All' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Banned' }));
    rerender();

    expect(rows()).toHaveLength(50);
    expect(screen.getByTestId('mod-log-results')).toHaveAttribute('aria-busy', 'true');
    // The old count is not the one of the new filter.
    expect(screen.queryByText('120 actions')).not.toBeInTheDocument();

    release();
    expect(await screen.findByText('2 actions')).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(screen.getByTestId('mod-log-results')).toHaveAttribute('aria-busy', 'false');
  });

  it('says that the log is empty', async () => {
    serveActions([]);
    view();

    expect(await screen.findByRole('heading', { name: 'No actions yet' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('clears the filters that no action matches, and moves the focus to the filters', async () => {
    server.use(
      api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) =>
        HttpResponse.json({
          data: {
            modLog: variables.filter.search
              ? toModLogPage([])
              : buildModLogPage(variables.first, { totalCount: 120 }),
          },
        }),
      ),
    );
    const { user, rerender } = view(
      '/log?types=BAN&mods=mod_birch&q=nothing&from=2026-11-01&to=2026-11-30',
    );
    expect(
      await screen.findByRole('heading', { name: 'No actions match the filters' }),
    ).toBeInTheDocument();
    const historyLength = window.history.length;

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    rerender();

    expect(window.location.search).toBe('');
    expect(window.history.length).toBe(historyLength + 1);
    expect(screen.getByRole('button', { name: 'Action: All' })).toHaveFocus();
    expect(searchBox()).toHaveValue('');
    expect(moderatorSelect()).toHaveValue('');
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(screen.getByLabelText('To')).toHaveValue('');
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows an error when the log cannot load, and Retry loads it', async () => {
    server.use(
      api.query('ModLog', () => HttpResponse.json(serverError), {
        once: true,
      }),
    );
    const { user } = view();

    expect(
      await screen.findByRole('heading', { name: "Couldn't load the mod log" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ actions?$/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows no count next to the error when a cached log cannot load again', async () => {
    const { rerender } = renderWithProviders(<ModLogScreen key="first visit" />, { route: '/log' });
    await screen.findByText('120 actions');
    server.use(api.query('ModLog', () => HttpResponse.json(serverError)));

    rerender(<ModLogScreen key="second visit" />);

    expect(
      await screen.findByRole('heading', { name: "Couldn't load the mod log" }),
    ).toBeInTheDocument();
    expect(screen.queryByText('120 actions')).not.toBeInTheDocument();
  });

  it('has no axe violations with actions', async () => {
    await renderScreen();
    await screen.findByRole('option', { name: 'mod_birch' });

    expect(await act(async () => axe(document.body))).toHaveNoViolations();
  });

  it('has no axe violations while it loads', async () => {
    const { release } = hold();
    view();
    await screen.findByRole('option', { name: 'mod_birch' });

    expect(await act(async () => axe(document.body))).toHaveNoViolations();

    release();
    await screen.findByRole('table');
  });

  it('has no axe violations without actions', async () => {
    serveActions([]);
    view('/log?q=nothing');
    await screen.findByRole('heading', { name: 'No actions match the filters' });
    await screen.findByRole('option', { name: 'mod_birch' });

    expect(await act(async () => axe(document.body))).toHaveNoViolations();
  });

  it('has no axe violations after an error', async () => {
    server.use(api.query('ModLog', () => HttpResponse.json(serverError)));
    view();
    await screen.findByRole('heading', { name: "Couldn't load the mod log" });
    await screen.findByRole('option', { name: 'mod_birch' });

    expect(await act(async () => axe(document.body))).toHaveNoViolations();
  });
});

describe('ModLogScreen: filters', () => {
  it('reads the filters from the URL', async () => {
    const requests = recordRequests();
    await renderScreen('/log?types=BAN,REMOVE&mods=mod_birch&q=spam&from=2026-11-03&to=2026-11-04');

    expect(screen.getByRole('button', { name: 'Action: Removed, Banned' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'mod_birch' })).toBeInTheDocument();
    expect(moderatorSelect()).toHaveValue('mod_birch');
    expect(searchBox()).toHaveValue('spam');
    expect(screen.getByLabelText('From')).toHaveValue('2026-11-03');
    expect(screen.getByLabelText('To')).toHaveValue('2026-11-04');
    expect(requests).toEqual([
      {
        first: 50,
        filter: {
          types: ['BAN', 'REMOVE'],
          moderatorUsernames: ['mod_birch'],
          search: 'spam',
          from: new Date(2026, 10, 3).toISOString(),
          to: new Date(2026, 10, 5).toISOString(),
        },
      },
    ]);
  });

  it('leaves the address alone when it opens', async () => {
    // Not in the order that a filter change writes.
    await renderScreen('/log?types=REMOVE,BAN&q=+two+words&from=nonsense');
    const historyLength = window.history.length;

    await act(() => new Promise((resolve) => setTimeout(resolve, DEBOUNCE_MS + 50)));

    expect(window.location.search).toBe('?types=REMOVE,BAN&q=+two+words&from=nonsense');
    expect(window.history.length).toBe(historyLength);
  });

  it('filters by the action types picked in the menu, which stays open', async () => {
    const requests = recordRequests();
    const { user, rerender } = await renderScreen();
    const historyLength = window.history.length;

    await user.click(screen.getByRole('button', { name: 'Action: All' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Banned' }));
    rerender();

    expect(window.location.search).toBe('?types=BAN');
    // Each change is a history entry, so Back takes it back.
    expect(window.history.length).toBe(historyLength + 1);
    expect(screen.getByRole('menuitemcheckbox', { name: 'Banned' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Action: Banned' })).toBeInTheDocument();
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ filter: { types: ['BAN'] } }));

    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Approved' }));
    rerender();

    expect(window.location.search).toBe('?types=APPROVE,BAN');
    expect(screen.getByRole('button', { name: 'Action: Approved, Banned' })).toBeInTheDocument();
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ filter: { types: ['APPROVE', 'BAN'] } }),
    );

    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Banned' }));
    rerender();

    expect(window.location.search).toBe('?types=APPROVE');
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ filter: { types: ['APPROVE'] } }));
    await screen.findByText('120 actions');
  });

  it('filters by a moderator', async () => {
    const requests = recordRequests();
    const { user, rerender } = await renderScreen();
    await screen.findByRole('option', { name: 'mod_birch' });
    const historyLength = window.history.length;

    await user.selectOptions(moderatorSelect(), 'mod_birch');
    expect(moderatorSelect()).toHaveValue('mod_birch');
    await followAddress('?mods=mod_birch', rerender);

    expect(window.history.length).toBe(historyLength + 1);
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ filter: { moderatorUsernames: ['mod_birch'] } }),
    );

    await user.selectOptions(moderatorSelect(), 'All moderators');
    await followAddress('', rerender);
    expect(await screen.findByText('120 actions')).toBeInTheDocument();
  });

  it('shows the moderators of a link, also several or unknown ones', async () => {
    await renderScreen('/log?mods=mod_birch,mod_gone');
    await screen.findByRole('option', { name: 'mod_birch' });

    expect(moderatorSelect()).toHaveDisplayValue('mod_birch, mod_gone');
  });

  it('tells when the moderators cannot load', async () => {
    server.use(api.query('ModLogMeta', () => HttpResponse.json(serverError)));
    await renderScreen();

    expect(
      await screen.findByRole('option', { name: "Couldn't load the moderators. Reload the page." }),
    ).toBeDisabled();
  });

  it('filters by a range of days', async () => {
    const requests = recordRequests();
    const { rerender } = await renderScreen();
    const historyLength = window.history.length;

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-03' } });
    await followAddress('?from=2026-11-03', rerender);
    expect(window.history.length).toBe(historyLength + 1);

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-04' } });
    await followAddress('?from=2026-11-03&to=2026-11-04', rerender);

    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({
        filter: {
          from: new Date(2026, 10, 3).toISOString(),
          to: new Date(2026, 10, 5).toISOString(),
        },
      }),
    );

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } });
    await followAddress('?to=2026-11-04', rerender);
    expect(await screen.findByText('120 actions')).toBeInTheDocument();
  });

  it('does not filter by a year that is not typed to its end', async () => {
    const requests = recordRequests();
    await renderScreen();

    await withStoppedClock(async () => {
      for (const value of ['0002-11-03', '0020-11-03', '0202-11-03']) {
        fireEvent.change(screen.getByLabelText('From'), { target: { value } });
        await act(() => jest.advanceTimersByTimeAsync(DEBOUNCE_MS));
        expect(screen.getByLabelText('From')).toHaveValue(value);
      }
    });

    expect(window.location.search).toBe('');
    expect(requests).toHaveLength(1);
  });

  it('explains a range that ends before it starts', async () => {
    await renderScreen('/log?from=2026-11-04&to=2026-11-03');

    const to = screen.getByLabelText('To');
    expect(to).toBeInvalid();
    expect(to).toHaveAccessibleDescription('Choose a day on or after the From day.');
  });

  it('takes a range of one day', async () => {
    await renderScreen('/log?from=2026-11-04&to=2026-11-04');

    expect(screen.getByLabelText('To')).toBeValid();
  });

  it('searches when the moderator stops typing, not before', async () => {
    const requests = recordRequests();
    const { rerender } = await renderScreen();
    const historyLength = window.history.length;

    await withStoppedClock(async (user) => {
      await user.type(searchBox(), 'sp');
      act(() => jest.advanceTimersByTime(DEBOUNCE_MS - 1));
      await user.type(searchBox(), 'am');
      act(() => jest.advanceTimersByTime(DEBOUNCE_MS - 1));
      expect(window.location.search).toBe('');

      act(() => jest.advanceTimersByTime(1));
      expect(window.location.search).toBe('?q=spam');
    });
    rerender();

    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]).toMatchObject({ filter: { search: 'spam' } });
    // Back leaves the page, not the letters of a search.
    expect(window.history.length).toBe(historyLength);
    expect(await screen.findByText('120 actions')).toBeInTheDocument();
  });

  it('searches without the spaces around the text, and leaves them in the field', async () => {
    const { user, rerender } = await renderScreen();

    await user.type(searchBox(), ' two words ');
    await followAddress('?q=two+words', rerender);

    expect(searchBox()).toHaveValue(' two words ');
    expect(await screen.findByText('120 actions')).toBeInTheDocument();
  });

  it('takes as many characters as the API does', async () => {
    await renderScreen();

    expect(searchBox()).toHaveAttribute('maxlength', '100');
  });

  it('follows the address after Back', async () => {
    serveFilteredLog();
    const { user, rerender } = await renderScreen('/log?q=old&from=2026-11-03&mods=mod_birch');
    expect(searchBox()).toHaveValue('old');
    await screen.findByRole('option', { name: 'mod_birch' });

    // Typed, and not in the address yet.
    await user.type(searchBox(), 'er');
    window.history.replaceState(null, '', '/log?q=back');
    rerender();

    expect(searchBox()).toHaveValue('back');
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(moderatorSelect()).toHaveValue('');
    await act(() => new Promise((resolve) => setTimeout(resolve, DEBOUNCE_MS + 50)));
    expect(window.location.search).toBe('?q=back');
  });

  it('keeps what the moderator types while the screen catches up with the address', async () => {
    const { rerender } = await renderScreen();

    await withStoppedClock(async (user) => {
      await user.type(searchBox(), 'foo');
      act(() => jest.advanceTimersByTime(DEBOUNCE_MS));
      expect(window.location.search).toBe('?q=foo');

      // The search went on, and the render of the first one comes late.
      await user.type(searchBox(), 'bar');
      act(() => jest.advanceTimersByTime(DEBOUNCE_MS));
      expect(window.location.search).toBe('?q=foobar');
      mockHeldSearch = '?q=foo';
      rerender();
      expect(searchBox()).toHaveValue('foobar');
    });
    mockHeldSearch = null;
    rerender();

    expect(searchBox()).toHaveValue('foobar');
    expect(window.location.search).toBe('?q=foobar');
    expect(await screen.findByText('120 actions')).toBeInTheDocument();
  });
});

describe('ModLogScreen: more actions', () => {
  it('appends the next pages and counts down what is left', async () => {
    const requests = recordRequests();
    const { user } = await renderScreen();
    expect(rows()).toHaveLength(50);

    await user.click(screen.getByRole('button', { name: 'Load 50 more · 70 left' }));

    const next = await screen.findByRole('button', { name: 'Load 20 more · 20 left' });
    expect(next).toHaveFocus();
    expect(rows()).toHaveLength(100);
    expect(cards()).toHaveLength(100);
    expect(cellsOf(rows()[50]!).Content).toHaveTextContent('Post 51');
    expect(requests.at(-1)).toMatchObject({ first: 50, after: 'log-cursor-50' });

    await user.click(next);

    // The button goes away with the focus: the message in its place takes it.
    const end = await screen.findByText('All 120 actions are shown.');
    expect(end).toHaveFocus();
    expect(rows()).toHaveLength(120);
    expect(screen.queryByRole('button', { name: /^Load/ })).not.toBeInTheDocument();
  });

  // NVDA does not read the new name of the focused button (11.5).
  it('announces the shown actions after a page that leaves more, but not after the last page', async () => {
    const { user } = await renderScreen();

    await user.click(screen.getByRole('button', { name: 'Load 50 more · 70 left' }));

    const next = await screen.findByRole('button', { name: 'Load 20 more · 20 left' });
    await waitFor(() => expect(liveRegionsWith('Showing 100 of 120 actions')).toHaveLength(1));

    await user.click(next);

    // The end line gets the focus, so screen readers read it.
    expect(await screen.findByText('All 120 actions are shown.')).toHaveFocus();
    expect(liveRegionsWith('Showing 120')).toHaveLength(0);
  });

  it('writes a large number of actions with separators', async () => {
    server.use(
      api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) =>
        HttpResponse.json({
          data: { modLog: buildModLogPage(variables.first, { totalCount: 2000 }) },
        }),
      ),
    );
    await renderScreen();

    expect(screen.getByText('2,000 actions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load 50 more · 1,950 left' })).toBeInTheDocument();
  });

  it('has no button and no end message when the first page is the whole log', async () => {
    serveActions([buildModLogAction(1)]);
    await renderScreen();

    expect(screen.queryByRole('button', { name: /^Load/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/are shown/)).not.toBeInTheDocument();
  });

  it('leaves the focus where it is when the end arrives after the moderator moved on', async () => {
    server.use(
      api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) => {
        const { first, after = null } = variables;
        return HttpResponse.json({
          data: { modLog: buildModLogPage(first, { after, totalCount: 60 }) },
        });
      }),
    );
    const { release } = hold(({ after }) => Boolean(after));
    const { user } = await renderScreen();

    await user.click(moreButton());
    await user.click(searchBox());
    release();

    await screen.findByText('All 60 actions are shown.');
    expect(searchBox()).toHaveFocus();
  });

  it('is busy while a page loads, and a second press sends nothing', async () => {
    const requests = recordRequests();
    const { release } = hold(({ after }) => after === 'log-cursor-50');
    const { user } = await renderScreen();

    await user.click(moreButton());
    await waitFor(() => expect(moreButton()).toHaveAttribute('aria-busy', 'true'));
    expect(screen.getByTestId('mod-log-results')).toHaveAttribute('aria-busy', 'true');
    await user.click(moreButton());

    release();
    await screen.findByRole('button', { name: 'Load 20 more · 20 left' });
    expect(requests).toHaveLength(2);
    expect(rows()).toHaveLength(100);
  });

  it('keeps the actions when a page cannot load, and Retry loads it', async () => {
    server.use(
      api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) =>
        variables.after ? HttpResponse.json(serverError) : undefined,
      ),
    );
    const { user } = await renderScreen();

    await user.click(moreButton());

    expect(await screen.findByText("Couldn't load more actions.")).toHaveAttribute('role', 'alert');
    expect(rows()).toHaveLength(50);
    const retry = screen.getByRole('button', { name: 'Retry' });
    // The same button: the focus stays on it.
    expect(retry).toHaveFocus();

    server.resetHandlers();
    await user.click(retry);

    expect(
      await screen.findByRole('button', { name: 'Load 20 more · 20 left' }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load more actions.")).not.toBeInTheDocument();
  });

  it('forgets a failed page when a filter changes', async () => {
    server.use(
      api.query<ModLogQuery, ModLogQueryVariables>('ModLog', ({ variables }) =>
        variables.after ? HttpResponse.json(serverError) : undefined,
      ),
    );
    const { user, rerender } = await renderScreen();
    await user.click(moreButton());
    await screen.findByText("Couldn't load more actions.");

    await user.click(screen.getByRole('button', { name: 'Action: All' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Banned' }));
    rerender();

    await waitFor(() => expect(moreButton()).toBeInTheDocument());
    expect(screen.queryByText("Couldn't load more actions.")).not.toBeInTheDocument();
    await screen.findByText('120 actions');
  });

  it('loads no page of the old filter while the actions of the new one load', async () => {
    const requests = recordRequests();
    const { release } = hold(({ filter }) => Boolean(filter.types?.length));
    const { user, rerender } = await renderScreen();

    await user.click(screen.getByRole('button', { name: 'Action: All' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Banned' }));
    rerender();
    await user.keyboard('{Escape}');
    await user.click(moreButton());

    release();
    await screen.findByText('120 actions');
    expect(requests.filter(({ after }) => after)).toEqual([]);
    expect(rows()).toHaveLength(50);
  });
});
