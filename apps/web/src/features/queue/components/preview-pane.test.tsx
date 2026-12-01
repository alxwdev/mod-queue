import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { graphql, HttpResponse } from 'msw';
import { Button } from '@/components/ui/button';
import type {
  ContentPreviewQuery,
  ContentPreviewQueryVariables,
  QueueQuery,
  QueueQueryVariables,
} from '@/gql/graphql';
import {
  buildContentPreview,
  buildQueuePage,
  type ContentPreviewData,
} from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { PreviewPane } from './preview-pane';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

/** Serves `content` for every `ContentPreview` request. */
function servePreview(content: ContentPreviewData) {
  server.use(
    api.query<ContentPreviewQuery, ContentPreviewQueryVariables>('ContentPreview', () =>
      HttpResponse.json({ data: { content } }),
    ),
  );
}

const basePreview = buildContentPreview(1);

// A post with three reports and an author with a removal, a ban and an active ban.
const richPreview = buildContentPreview(1, {
  reportCount: 3,
  reasonCounts: [
    { __typename: 'ReasonCount', reason: 'SPAM', count: 2 },
    { __typename: 'ReasonCount', reason: 'OFF_TOPIC', count: 1 },
  ],
  reports: [
    {
      __typename: 'Report',
      id: 'report-3',
      reason: 'OFF_TOPIC',
      note: 'Not about travel at all.',
      createdAt: '2026-11-01T03:00:00.000Z',
    },
    {
      __typename: 'Report',
      id: 'report-2',
      reason: 'SPAM',
      note: null,
      createdAt: '2026-11-01T02:00:00.000Z',
    },
    {
      __typename: 'Report',
      id: 'report-1',
      reason: 'SPAM',
      note: 'Same link in every thread.',
      createdAt: '2026-11-01T01:00:00.000Z',
    },
  ],
  author: {
    ...basePreview.author,
    stats: { __typename: 'AuthorStats', removals: 2, bans: 1 },
    activeBan: {
      __typename: 'Ban',
      createdAt: '2026-10-29T12:00:00.000Z',
      expiresAt: '2026-12-05T12:00:00.000Z',
    },
    history: [
      {
        __typename: 'ModAction',
        id: 'action-2',
        type: 'BAN',
        createdAt: '2026-10-29T12:00:00.000Z',
        reasonTitle: 'Spam',
        banDurationDays: 7,
        moderator: { __typename: 'Moderator', id: 'moderator-birch', username: 'mod_birch' },
      },
      {
        __typename: 'ModAction',
        id: 'action-1',
        type: 'REMOVE',
        createdAt: '2026-10-20T12:00:00.000Z',
        reasonTitle: 'Off-topic',
        banDurationDays: null,
        moderator: { __typename: 'Moderator', id: 'moderator-cedar', username: 'mod_cedar' },
      },
    ],
  },
});

function textsOf(list: HTMLElement) {
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
}

/** The text of an element without its `aria-hidden` parts. */
function spokenText(element: HTMLElement) {
  const copy = element.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent.replace(/\s+/g, ' ');
}

describe('PreviewPane', () => {
  it('renders the header, the content, the report summary and the author history', async () => {
    servePreview(richPreview);
    renderWithProviders(<PreviewPane contentId="content-00001" />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Post 1' })).toBeInTheDocument();
    // The header: type, community, author, posted time and status.
    expect(screen.getByText('Post')).toBeInTheDocument();
    expect(screen.getByText('Budget Travel')).toBeInTheDocument();
    // Also in the author section.
    expect(screen.getAllByText('user_1')).toHaveLength(2);
    expect(screen.getByText(/^Posted \d+ d ago$/)).toHaveAttribute(
      'datetime',
      richPreview.createdAt,
    );
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('The body of post 1.')).toBeInTheDocument();
    expect(screen.queryByText(/^Reply to:/)).not.toBeInTheDocument();

    const reports = screen.getByRole('region', { name: '3 reports' });
    expect(textsOf(within(reports).getByRole('list', { name: 'Reports per reason' }))).toEqual([
      'Spam 2',
      'Off-topic 1',
    ]);
    const latest = within(reports).getByRole('list', { name: 'Latest reports' });
    expect(within(latest).getAllByRole('listitem')).toHaveLength(3);
    expect(within(latest).getByText('Not about travel at all.')).toBeInTheDocument();
    expect(within(latest).getByText('Same link in every thread.')).toBeInTheDocument();

    const author = screen.getByRole('region', { name: 'Author' });
    expect(author).toHaveTextContent('user_1');
    expect(author).toHaveTextContent('2 removals');
    expect(author).toHaveTextContent('1 ban');
    expect(within(author).getByText('Banned until Dec 5, 2026')).toBeInTheDocument();
    const history = textsOf(within(author).getByRole('list', { name: 'Removals and bans' }));
    expect(history).toHaveLength(2);
    expect(history[0]).toMatch(/^Banned for 7 days · Spam · by mod_birch · \d+ d ago$/);
    expect(history[1]).toMatch(/^Removed · Off-topic · by mod_cedar · \d+ d ago$/);
  });

  it('keeps the words of a line apart without the separators', async () => {
    servePreview(richPreview);
    renderWithProviders(<PreviewPane contentId="content-00001" />);
    await screen.findByRole('heading', { level: 2, name: 'Post 1' });

    expect(spokenText(screen.getByRole('region', { name: 'Preview' }))).toMatch(
      /^Post Budget Travel user_1 Posted \d+ d ago Pending/,
    );
    const [latestReport] = within(
      screen.getByRole('list', { name: 'Latest reports' }),
    ).getAllByRole('listitem');
    expect(spokenText(latestReport!)).toMatch(/^Off-topic \d+ d ago/);
    expect(spokenText(screen.getByRole('region', { name: 'Author' }))).toMatch(
      /user_1 joined .+ ago 2 removals 1 ban/,
    );
    const [lastAction] = within(
      screen.getByRole('list', { name: 'Removals and bans' }),
    ).getAllByRole('listitem');
    expect(spokenText(lastAction!)).toMatch(/^Banned for 7 days Spam by mod_birch \d+ d ago$/);
  });

  it('shows the post that a comment replies to', async () => {
    servePreview(buildContentPreview(2));
    renderWithProviders(<PreviewPane contentId="content-00002" />);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Comment by user_2' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Reply to: Post 1')).toBeInTheDocument();
    expect(screen.getByText('The text of comment 2.')).toBeInTheDocument();
  });

  it('shows a permanent ban and an author without removals or bans', async () => {
    servePreview(
      buildContentPreview(1, {
        author: {
          ...basePreview.author,
          activeBan: { __typename: 'Ban', createdAt: '2026-10-29T12:00:00.000Z', expiresAt: null },
        },
      }),
    );
    renderWithProviders(<PreviewPane contentId="content-00001" />);

    const author = await screen.findByRole('region', { name: 'Author' });
    expect(within(author).getByText('Banned permanently')).toBeInTheDocument();
    expect(author).toHaveTextContent('0 removals');
    expect(author).toHaveTextContent('No removals or bans.');
  });

  it('keeps the actions on for a pending item', async () => {
    servePreview(basePreview);
    renderWithProviders(
      <PreviewPane contentId="content-00001" actions={<Button>Approve</Button>} />,
    );

    await screen.findByRole('heading', { level: 2, name: 'Post 1' });

    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });

  it('shows who handled an item that is no longer pending and turns its actions off', async () => {
    servePreview(
      buildContentPreview(1, {
        status: 'APPROVED',
        handledBy: { __typename: 'Moderator', id: 'moderator-birch', username: 'mod_birch' },
      }),
    );
    renderWithProviders(
      <PreviewPane contentId="content-00001" actions={<Button>Approve</Button>} />,
    );

    expect(await screen.findByText('Approved by mod_birch')).toBeInTheDocument();
    expect(screen.queryByText('Pending')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
  });

  it('shows a skeleton while the item loads', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      api.query<ContentPreviewQuery, ContentPreviewQueryVariables>('ContentPreview', async () => {
        await held;
        return HttpResponse.json({ data: { content: basePreview } });
      }),
    );
    renderWithProviders(<PreviewPane contentId="content-00001" />);

    expect(screen.getByText('Loading the report')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();

    release();

    expect(await screen.findByRole('heading', { level: 2, name: 'Post 1' })).toBeInTheDocument();
    expect(screen.queryByText('Loading the report')).not.toBeInTheDocument();
  });

  it('shows an error with Retry, which loads the item', async () => {
    server.use(
      api.query('ContentPreview', () => HttpResponse.json({ errors: [{ message: 'Boom' }] }), {
        once: true,
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<PreviewPane contentId="content-00001" />);

    expect(
      await screen.findByRole('heading', { level: 2, name: "Couldn't load the report" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Post 1' })).toBeInTheDocument();
  });

  it('says so when the item does not exist', async () => {
    renderWithProviders(<PreviewPane contentId="unknown-id" />);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Report not found' }),
    ).toBeInTheDocument();
  });

  it('lets the keyboard reach the text, which has no controls', async () => {
    servePreview(richPreview);
    renderWithProviders(<PreviewPane contentId="content-00001" />);
    await screen.findByRole('heading', { level: 2, name: 'Post 1' });

    // The scroll container takes the focus, so the arrow keys scroll it.
    expect(screen.getByRole('region', { name: 'Preview' })).toHaveAttribute('tabindex', '0');
  });

  it('has no axe violations', async () => {
    servePreview(richPreview);
    const { container } = renderWithProviders(
      <PreviewPane contentId="content-00001" actions={<Button>Approve</Button>} />,
    );
    await screen.findByRole('heading', { level: 2, name: 'Post 1' });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('QueueScreen preview on desktop', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  async function renderScreen(route = '/queue') {
    const user = userEvent.setup();
    renderWithProviders(<QueueScreen />, { route });
    await screen.findByRole('listbox', { name: 'Report queue' });
    return { user };
  }

  function rowOf(n: number) {
    return within(screen.getByRole('listbox', { name: 'Report queue' })).getAllByRole('option')[
      n - 1
    ]!;
  }

  it('does not ask for a report while the queue loads', async () => {
    renderWithProviders(<QueueScreen />, { route: '/queue' });

    // The first item becomes active when the queue arrives.
    expect(screen.queryByRole('heading', { name: 'No report selected' })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Post 1' })).toBeInTheDocument();
  });

  it('asks for a report when the queue is empty', async () => {
    server.use(
      api.query<QueueQuery, QueueQueryVariables>('Queue', () =>
        HttpResponse.json({ data: { queue: buildQueuePage(0, { totalCount: 0 }) } }),
      ),
    );
    renderWithProviders(<QueueScreen />, { route: '/queue' });

    await screen.findByRole('heading', { level: 2, name: 'Queue is clear' });
    expect(screen.getByRole('heading', { level: 2, name: 'No report selected' })).toBeVisible();
  });

  it('shows the preview of the first item when the queue loads', async () => {
    await renderScreen();

    expect(await screen.findByRole('heading', { level: 2, name: 'Post 1' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No report selected' })).not.toBeInTheDocument();
    expect(rowOf(1)).toHaveAttribute('tabindex', '0');
  });

  it('shows the preview of the clicked row', async () => {
    const { user } = await renderScreen();

    await user.click(rowOf(3));

    expect(await screen.findByRole('heading', { level: 2, name: 'Post 3' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No report selected' })).not.toBeInTheDocument();
    // Desktop: the preview is inline and no sheet opens; the URL names the active item (task 8.1).
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe('?item=content-00003'));
  });

  it('loads the preview of the next item, so it shows at once when that item opens', async () => {
    const ids: string[] = [];
    server.events.on('request:start', async ({ request }) => {
      const body = (await request.clone().json()) as {
        operationName: string;
        variables: { id?: string };
      };
      if (body.operationName === 'ContentPreview' && body.variables.id) ids.push(body.variables.id);
    });
    const { user } = await renderScreen();

    await user.click(rowOf(3));
    await screen.findByRole('heading', { level: 2, name: 'Post 3' });
    // The pane and the prefetch send their requests in no fixed order. The first item is active
    // after the load, so the previews of items 1 and 2 load too.
    await waitFor(() =>
      expect(ids.toSorted()).toEqual([
        'content-00001',
        'content-00002',
        'content-00003',
        'content-00004',
      ]),
    );

    await user.click(rowOf(4));

    // From the cache, before any response.
    expect(
      screen.getByRole('heading', { level: 2, name: 'Comment by user_4' }),
    ).toBeInTheDocument();
    server.events.removeAllListeners();
  });

  it('opens the preview of the item in the URL', async () => {
    await renderScreen('/queue?item=content-00005');

    expect(await screen.findByRole('heading', { level: 2, name: 'Post 5' })).toBeInTheDocument();
    // The active row is the tab stop of the list.
    expect(rowOf(5)).toHaveAttribute('tabindex', '0');
  });
});
