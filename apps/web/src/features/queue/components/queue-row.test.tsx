import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import type { ComponentProps } from 'react';
import { QueueRow, topReasonOf } from './queue-row';

type QueueRowProps = ComponentProps<typeof QueueRow>;

const postProps: QueueRowProps = {
  id: 'content-00001',
  type: 'POST',
  title: 'Cheap flights to Lisbon',
  body: 'The body of the post.',
  communityName: 'Budget Travel',
  authorUsername: 'user_1',
  topReason: 'SPAM',
  otherReasonCount: 1,
  reportCount: 5,
  firstReportedAt: '2026-11-28T09:00:00.000Z',
  age: '3 h',
  position: 3,
  queueSize: 10512,
  start: 144,
  minHeight: 72,
  measureRef: () => {},
  isActive: false,
  isSelected: false,
  isTabStop: false,
  onActivate: () => {},
  onToggleSelect: () => {},
};

// An option needs a listbox around it.
function renderRow(overrides: Partial<QueueRowProps> = {}) {
  return render(
    <div role="listbox" aria-label="Report queue" aria-multiselectable="true">
      <QueueRow {...postProps} {...overrides} />
    </div>,
  );
}

describe('QueueRow', () => {
  it('shows the post title, type, community, author, top reason, report count and age', () => {
    renderRow();

    const option = screen.getByRole('option');
    expect(option).toHaveTextContent('Cheap flights to Lisbon');
    expect(option).not.toHaveTextContent('The body of the post.');
    expect(option).toHaveTextContent('Post');
    expect(option).toHaveTextContent('Budget Travel');
    expect(option).toHaveTextContent('user_1');
    expect(screen.getByText('Spam')).toBeInTheDocument();
    expect(option).toHaveTextContent(/\+1 more reason(?!s)/);
    expect(option).toHaveTextContent('5 reports');
    expect(screen.getByText('3 h')).toHaveAttribute('datetime', '2026-11-28T09:00:00.000Z');
  });

  it('shows the body of a comment', () => {
    renderRow({ type: 'COMMENT', title: null, body: 'The text of the comment.' });

    const option = screen.getByRole('option');
    expect(option).toHaveTextContent('Comment');
    expect(option).toHaveTextContent('The text of the comment.');
  });

  it('leaves out "+N" without other reasons and counts in the plural', () => {
    renderRow({ otherReasonCount: 0, reportCount: 1 });

    const option = screen.getByRole('option');
    expect(option).not.toHaveTextContent('+');
    expect(option).toHaveTextContent('1 report');
    expect(option).not.toHaveTextContent('1 reports');
  });

  it('counts several other reasons in the plural', () => {
    renderRow({ otherReasonCount: 2 });

    expect(screen.getByRole('option')).toHaveTextContent('+2 more reasons');
  });

  it('has the option id, position, size, selection state and tab stop', () => {
    const { rerender } = renderRow();

    const option = screen.getByRole('option', { selected: false });
    expect(option).toHaveAttribute('id', 'queue-row-content-00001');
    expect(option).toHaveAttribute('aria-posinset', '3');
    expect(option).toHaveAttribute('aria-setsize', '10512');
    expect(option).toHaveAttribute('tabindex', '-1');

    rerender(
      <div role="listbox" aria-label="Report queue" aria-multiselectable="true">
        <QueueRow {...postProps} isSelected isTabStop />
      </div>,
    );

    expect(screen.getByRole('option', { selected: true })).toHaveAttribute('tabindex', '0');
  });

  it('activates the row on a click', async () => {
    const user = userEvent.setup();
    const onActivate = jest.fn();
    const onToggleSelect = jest.fn();
    renderRow({ onActivate, onToggleSelect });

    await user.click(screen.getByText('Cheap flights to Lisbon'));

    expect(onActivate).toHaveBeenCalledWith('content-00001');
    expect(onToggleSelect).not.toHaveBeenCalled();
  });

  it('toggles the selection on a click in the checkbox area without activating the row', async () => {
    const user = userEvent.setup();
    const onActivate = jest.fn();
    const onToggleSelect = jest.fn();
    renderRow({ onActivate, onToggleSelect });

    await user.click(screen.getByTestId('queue-row-checkbox'));

    expect(onToggleSelect).toHaveBeenCalledWith('content-00001');
    expect(onActivate).not.toHaveBeenCalled();
    // The mousedown keeps the focus where it was.
    expect(screen.getByRole('option')).not.toHaveFocus();
  });

  it('has no axe violations when active and selected', async () => {
    const { container } = renderRow({ isActive: true, isSelected: true, isTabStop: true });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('topReasonOf', () => {
  it('picks the reason with the most reports and counts the others', () => {
    expect(
      topReasonOf([
        { reason: 'SPAM', count: 1 },
        { reason: 'MISLEADING', count: 3 },
        { reason: 'OTHER', count: 2 },
      ]),
    ).toEqual({ topReason: 'MISLEADING', otherReasonCount: 2 });
  });

  it('picks the reason that comes first in REPORT_REASONS on a tie', () => {
    expect(
      topReasonOf([
        { reason: 'OTHER', count: 2 },
        { reason: 'OFF_TOPIC', count: 2 },
      ]),
    ).toEqual({ topReason: 'OFF_TOPIC', otherReasonCount: 1 });
  });

  it('gives no reason for an empty list', () => {
    expect(topReasonOf([])).toEqual({ topReason: null, otherReasonCount: 0 });
  });
});
