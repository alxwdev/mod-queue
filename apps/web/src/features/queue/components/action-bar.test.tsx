import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { renderWithProviders } from '@/test/render';
import { ActionBar } from './action-bar';

const SETTINGS_KEY = 'modqueue:settings';

function renderActionBar() {
  const onApprove = jest.fn();
  const user = userEvent.setup();
  const view = renderWithProviders(<ActionBar onApprove={onApprove} />);
  return { onApprove, user, container: view.container };
}

describe('ActionBar', () => {
  afterEach(() => window.localStorage.clear());

  it('has the three actions, and Approve approves', async () => {
    const { onApprove, user } = renderActionBar();

    await user.click(screen.getByRole('button', { name: 'Approve' }));

    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Remove…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ban…' })).toBeInTheDocument();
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

  it('keeps Remove… and Ban… unavailable until task 9.2, with the reason on keyboard focus', async () => {
    const { user } = renderActionBar();
    const remove = screen.getByRole('button', { name: 'Remove…' });
    const ban = screen.getByRole('button', { name: 'Ban…' });

    expect(screen.getByRole('button', { name: 'Approve' })).not.toHaveAttribute('aria-disabled');
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(ban).toHaveAttribute('aria-disabled', 'true');

    // aria-disabled, not disabled: the buttons stay focusable, so the keyboard reaches the reason.
    await user.tab();
    await user.tab();
    expect(remove).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Available after task 9.2');

    await user.tab();
    expect(ban).toHaveFocus();
  });

  it('has no axe violations', async () => {
    const { container } = renderActionBar();

    expect(await axe(container)).toHaveNoViolations();
  });
});
