import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { SettingsProvider } from '@/features/settings/settings-provider';
import { ShortcutHint } from './shortcut-hint';

function renderHints() {
  return render(
    <p>
      Approve <ShortcutHint id="approve" />, help <ShortcutHint id="help" />
    </p>,
    { wrapper: SettingsProvider },
  );
}

describe('ShortcutHint', () => {
  afterEach(() => window.localStorage.clear());

  it('shows the key of the shortcut as keyboard input', () => {
    renderHints();

    expect(screen.getByText('A', { selector: 'kbd' })).toBeInTheDocument();
    expect(screen.getByText('?', { selector: 'kbd' })).toBeInTheDocument();
  });

  it('shows nothing while single-key shortcuts are off', () => {
    window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
    renderHints();

    expect(screen.getByRole('paragraph')).toHaveTextContent('Approve , help');
    expect(screen.queryByText('A', { selector: 'kbd' })).not.toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderHints();

    expect(await axe(container)).toHaveNoViolations();
  });
});
