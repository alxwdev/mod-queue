import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { graphql, HttpResponse } from 'msw';
import { AppShell } from '@/components/layout/app-shell';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';

// Jest runs no App Router: the navigation of the shell reads the path from the URL.
jest.mock('next/navigation', () => ({ usePathname: () => window.location.pathname }));

const SETTINGS_KEY = 'modqueue:settings';
const moderator = { __typename: 'Moderator', id: 'm1', username: 'mod_aurora' };

async function renderShell() {
  const view = renderWithProviders(
    <AppShell>
      <h1>Queue</h1>
      <button type="button">Queue row</button>
    </AppShell>,
    { route: '/queue' },
  );
  // The switcher query ends after the render; waiting for it keeps its update inside act.
  await screen.findByRole('button', { name: 'Acting as mod_aurora' });
  return view;
}

function queryDialog() {
  return screen.queryByRole('dialog', { name: 'Keyboard shortcuts' });
}

// The key names and the action of each row of a group table.
function rowsOf(group: string) {
  const table = screen.getByRole('table', { name: group });
  // The first row holds the column headers.
  const [, ...rows] = within(table).getAllByRole('row');
  return rows.map((row) => [
    within(row)
      .getAllByText(/./, { selector: 'kbd' })
      .map((key) => key.textContent),
    within(row).getAllByRole('cell').at(-1)?.textContent,
  ]);
}

describe('ShortcutsDialog', () => {
  beforeEach(() => {
    server.use(
      graphql
        .link('/api/graphql')
        .query('ModeratorSwitcher', () =>
          HttpResponse.json({ data: { me: moderator, moderators: [moderator] } }),
        ),
    );
  });

  afterEach(() => window.localStorage.clear());

  it('opens with ? and with the header button', async () => {
    const user = userEvent.setup();
    await renderShell();
    const button = screen.getByRole('button', { name: 'Keyboard shortcuts' });
    expect(button).toHaveAttribute('aria-keyshortcuts', 'Shift+/');

    await user.keyboard('?');
    expect(queryDialog()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(queryDialog()).not.toBeInTheDocument();

    await user.click(button);
    expect(queryDialog()).toBeInTheDocument();
  });

  it('opens from the Settings menu', async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('menuitem', { name: 'Keyboard shortcuts' }));

    expect(queryDialog()).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('lists the shortcuts of the registry by group, with the notes about the targets and screen readers', async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard('?');

    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(dialog).toHaveAccessibleDescription(
      'Actions apply to the selected items, or to the current item when nothing is selected.',
    );
    // Narrator scan mode keeps letters such as `b` (B2).
    expect(within(dialog).getByRole('switch')).toHaveAccessibleDescription(
      'If the single keys do nothing, press NVDA + Space with NVDA, or Narrator + Space with Narrator.',
    );
    const tables = within(dialog).getAllByRole('table');
    expect(tables).toHaveLength(4);
    ['Navigation', 'Selection', 'Actions', 'General'].forEach((name, index) =>
      expect(tables[index]).toHaveAccessibleName(name),
    );
    expect(rowsOf('Navigation')).toEqual([
      [['J'], 'Next item'],
      [['K'], 'Previous item'],
      [['↓', '↑', 'Home', 'End'], 'Next / previous, first / last loaded item'],
      [['Enter'], 'Move the focus to the preview (desktop) or open the item sheet'],
      [['Esc'], 'Close the sheet, clear the selection or leave the preview'],
    ]);
    expect(rowsOf('Selection')).toEqual([
      [['X'], 'Select / deselect the current item'],
      [['Space'], 'Select / deselect the current item'],
    ]);
    expect(rowsOf('Actions')).toEqual([
      [['A'], 'Approve'],
      [['R'], 'Remove…'],
      [['B'], 'Ban author…'],
      [['Z'], 'Undo the last action'],
      [['Ctrl + Z', '⌘ + Z'], 'Undo the last action, also with single-key shortcuts off'],
      [['Ctrl + Enter', '⌘ + Enter'], 'Submit the remove or ban dialog'],
    ]);
    expect(rowsOf('General')).toEqual([[['?'], 'Keyboard shortcuts']]);
  });

  it('turns single-key shortcuts off with its switch and remembers it', async () => {
    const user = userEvent.setup();
    const { unmount } = await renderShell();

    await user.keyboard('?');
    const toggle = screen.getByRole('switch', { name: 'Single-key shortcuts' });
    expect(toggle).toBeChecked();
    await user.click(toggle);

    expect(toggle).not.toBeChecked();
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? 'null')).toMatchObject({
      shortcutsEnabled: false,
    });
    unmount();
    await renderShell();
    await user.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    expect(screen.getByRole('switch', { name: 'Single-key shortcuts' })).not.toBeChecked();
  });

  it('ignores ? while single-key shortcuts are off, but the header button still opens it', async () => {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ shortcutsEnabled: false }));
    const user = userEvent.setup();
    await renderShell();
    const button = screen.getByRole('button', { name: 'Keyboard shortcuts' });
    expect(button).not.toHaveAttribute('aria-keyshortcuts');

    await user.keyboard('?');
    expect(queryDialog()).not.toBeInTheDocument();

    await user.click(button);
    expect(queryDialog()).toBeInTheDocument();
  });

  it('returns the focus to the header button', async () => {
    const user = userEvent.setup();
    await renderShell();
    const button = screen.getByRole('button', { name: 'Keyboard shortcuts' });

    await user.click(button);
    // Radix focuses the first control of the body.
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Single-key shortcuts' })).toHaveFocus(),
    );
    await user.keyboard('{Escape}');

    await waitFor(() => expect(button).toHaveFocus());
  });

  it('returns the focus to the element that had it when ? was pressed', async () => {
    const user = userEvent.setup();
    await renderShell();
    const row = screen.getByRole('button', { name: 'Queue row' });
    row.focus();

    await user.keyboard('?');
    await user.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(row).toHaveFocus());
  });

  it('returns the focus to the Settings button after it opened from the Settings menu', async () => {
    const user = userEvent.setup();
    await renderShell();
    const settings = screen.getByRole('button', { name: 'Settings' });

    act(() => settings.focus());
    await user.keyboard('{Enter}');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Keyboard shortcuts' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Single-key shortcuts' })).toHaveFocus(),
    );
    await user.keyboard('{Escape}');

    await waitFor(() => expect(settings).toHaveFocus());
  });

  it('has no axe violations', async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard('?');

    expect(await axe(document.body)).toHaveNoViolations();
  });
});
