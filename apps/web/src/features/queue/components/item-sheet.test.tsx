import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { renderWithProviders } from '@/test/render';
import { mockViewport } from '@/test/viewport';
import { QueueScreen } from './queue-screen';

// Jest runs no App Router; the mock reads the address at each render, so a test calls rerender()
// after a URL change (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const TABLET_PX = 800;
const PHONE_PX = 375;

let viewport: ReturnType<typeof mockViewport>;

async function renderScreen(width: number, route = '/queue') {
  viewport = mockViewport(width);
  const user = userEvent.setup();
  const view = renderWithProviders(<QueueScreen />, { route });
  // Hidden while a sheet that the URL opens is open.
  await screen.findByRole('listbox', { name: 'Report queue', hidden: true });
  return { user, rerender: () => view.rerender(<QueueScreen />) };
}

// While a sheet is open, Radix hides the rest of the page from the accessibility tree.
function rowOf(n: number) {
  return screen.getAllByRole('option', { hidden: true })[n - 1]!;
}

/** Waits until Back or Forward has changed the address, then renders the new address. */
async function afterHistoryMove(search: string, rerender: () => void) {
  await waitFor(() => expect(window.location.search).toBe(search));
  rerender();
}

describe('ItemSheet', () => {
  afterEach(() => {
    viewport.restore();
    window.history.replaceState(null, '', '/');
  });

  it('opens on tablet as a dialog with the focus on the preview, which still loads', async () => {
    const { user } = await renderScreen(TABLET_PX);
    const historyLength = window.history.length;

    await user.click(rowOf(3));

    const sheet = await screen.findByRole('dialog', { name: 'Report details' });
    expect(window.location.search).toBe('?item=content-00003');
    expect(window.history.length).toBe(historyLength + 1);
    expect(within(sheet).getByRole('region', { name: 'Preview' })).toHaveFocus();
    expect(
      await within(sheet).findByRole('heading', { level: 2, name: 'Post 3' }),
    ).toBeInTheDocument();
    // No inline preview below desktop.
    expect(screen.queryByRole('heading', { name: 'No report selected' })).not.toBeInTheDocument();
  });

  it('opens with the focus on the heading of an item that has loaded before', async () => {
    const { user, rerender } = await renderScreen(TABLET_PX);
    await user.click(rowOf(3));
    await screen.findByRole('heading', { level: 2, name: 'Post 3' });
    await user.keyboard('{Escape}');
    await afterHistoryMove('', rerender);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(rowOf(3));

    await screen.findByRole('dialog', { name: 'Report details' });
    expect(screen.getByRole('heading', { level: 2, name: 'Post 3' })).toHaveFocus();
  });

  it('closes with Esc by going back, and returns the focus to the row', async () => {
    const { user, rerender } = await renderScreen(TABLET_PX);
    await user.click(rowOf(3));
    await screen.findByRole('dialog', { name: 'Report details' });

    await user.keyboard('{Escape}');
    await afterHistoryMove('', rerender);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(rowOf(3)).toHaveFocus());

    // The close went back to the queue entry, so the next Back leaves the queue (renderWithProviders
    // pushed /queue after /).
    act(() => window.history.back());
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });

  it('adds the item to the URL on phone, and Back closes the sheet', async () => {
    const { user, rerender } = await renderScreen(PHONE_PX);

    await user.click(rowOf(2));

    expect(window.location.search).toBe('?item=content-00002');
    const sheet = await screen.findByRole('dialog', { name: 'Report details' });
    expect(
      await within(sheet).findByRole('heading', { level: 2, name: 'Comment by user_2' }),
    ).toBeInTheDocument();

    act(() => window.history.back());
    await afterHistoryMove('', rerender);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the item of the URL and closes with X without a new history entry', async () => {
    const { user, rerender } = await renderScreen(PHONE_PX, '/queue?item=content-00005');
    const historyLength = window.history.length;

    const sheet = await screen.findByRole('dialog', { name: 'Report details' });
    expect(
      await within(sheet).findByRole('heading', { level: 2, name: 'Post 5' }),
    ).toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    rerender();

    // The sheet was not opened here, so going back would leave the queue: the URL is replaced.
    expect(window.location.search).toBe('');
    expect(window.history.length).toBe(historyLength);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(rowOf(5)).toHaveFocus());
  });

  it('gives way to the inline preview when the window becomes desktop-wide', async () => {
    const { user } = await renderScreen(TABLET_PX);
    await user.click(rowOf(3));
    await screen.findByRole('dialog', { name: 'Report details' });

    act(() => viewport.resize(1280));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('heading', { level: 2, name: 'Post 3' })).toBeInTheDocument();
  });

  it('has no axe violations while open', async () => {
    const { user } = await renderScreen(TABLET_PX);
    await user.click(rowOf(3));
    const sheet = await screen.findByRole('dialog', { name: 'Report details' });
    await within(sheet).findByRole('heading', { level: 2, name: 'Post 3' });

    // The sheet is in a portal at the end of <body>.
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
