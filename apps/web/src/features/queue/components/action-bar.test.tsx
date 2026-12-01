import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { renderWithProviders } from '@/test/render';
import { ActionBar } from './action-bar';

const SETTINGS_KEY = 'modqueue:settings';

function renderActionBar() {
  const handlers = { onApprove: jest.fn(), onRemove: jest.fn(), onBan: jest.fn() };
  const user = userEvent.setup();
  const view = renderWithProviders(<ActionBar {...handlers} />);
  return { ...handlers, user, container: view.container };
}

describe('ActionBar', () => {
  afterEach(() => window.localStorage.clear());

  it('has the three actions', async () => {
    const { onApprove, onRemove, onBan, user } = renderActionBar();

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect([onApprove, onRemove, onBan].map((mock) => mock.mock.calls.length)).toEqual([1, 0, 0]);

    await user.click(screen.getByRole('button', { name: 'Remove…' }));
    expect([onApprove, onRemove, onBan].map((mock) => mock.mock.calls.length)).toEqual([1, 1, 0]);

    await user.click(screen.getByRole('button', { name: 'Ban…' }));
    expect([onApprove, onRemove, onBan].map((mock) => mock.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('names the single-key shortcuts of the actions while shortcuts are on', () => {
    renderActionBar();

    expect(screen.getByRole('button', { name: 'Approve' })).toHaveAttribute(
      'aria-keyshortcuts',
      'A',
    );
    expect(screen.getByRole('button', { name: 'Remove…' })).toHaveAttribute(
      'aria-keyshortcuts',
      'R',
    );
    expect(screen.getByRole('button', { name: 'Ban…' })).toHaveAttribute('aria-keyshortcuts', 'B');
  });

  it('names no shortcuts while shortcuts are off', () => {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ shortcutsEnabled: false }));
    renderActionBar();

    for (const name of ['Approve', 'Remove…', 'Ban…']) {
      expect(screen.getByRole('button', { name })).not.toHaveAttribute('aria-keyshortcuts');
    }
  });

  it('has no axe violations', async () => {
    const { container } = renderActionBar();

    expect(await axe(container)).toHaveNoViolations();
  });
});
