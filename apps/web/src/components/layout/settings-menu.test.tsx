import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { renderWithProviders } from '@/test/render';
import { SettingsMenu } from './settings-menu';

function renderMenu(onOpenShortcuts = jest.fn()) {
  return renderWithProviders(<SettingsMenu onOpenShortcuts={onOpenShortcuts} />);
}

describe('SettingsMenu', () => {
  afterEach(() => window.localStorage.clear());

  it('turns single-key shortcuts off by keyboard and remembers it', async () => {
    const user = userEvent.setup();
    const { unmount } = renderMenu();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus();
    await user.keyboard('{Enter}');
    const item = screen.getByRole('menuitemcheckbox', { name: 'Single-key shortcuts' });
    expect(item).toBeChecked();
    expect(item).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    unmount();
    renderMenu();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Single-key shortcuts' }),
    ).not.toBeChecked();
  });

  it('asks for the shortcuts dialog and gives the Settings button the focus after it', async () => {
    const user = userEvent.setup();
    const onOpenShortcuts = jest.fn();
    renderMenu(onOpenShortcuts);
    const settings = screen.getByRole('button', { name: 'Settings' });

    await user.click(settings);
    await user.click(screen.getByRole('menuitem', { name: 'Keyboard shortcuts' }));

    expect(onOpenShortcuts).toHaveBeenCalledTimes(1);
    expect(onOpenShortcuts).toHaveBeenCalledWith(settings);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('has no axe violations with the menu open', async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'Settings' }));

    expect(await axe(document.body)).toHaveNoViolations();
  });
});
