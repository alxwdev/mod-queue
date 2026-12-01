import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { Button } from '@/components/ui/button';
import { PageHeader } from './page-header';

describe('PageHeader', () => {
  it('shows the page title as the level 1 heading', () => {
    render(<PageHeader title="Mod log" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Mod log' })).toBeInTheDocument();
  });

  it('shows the actions next to the title', () => {
    render(<PageHeader title="Removal reasons" actions={<Button>New reason</Button>} />);

    expect(screen.getByRole('button', { name: 'New reason' })).toBeInTheDocument();
    // Not inside the heading: its name is the title only.
    expect(screen.getByRole('heading', { level: 1, name: 'Removal reasons' })).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = render(
      <PageHeader title="Mod log" actions={<Button>New reason</Button>} />,
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
