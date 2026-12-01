import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { AnnouncerProvider, useAnnounce } from './announcer';

function AnnounceButtons() {
  const announce = useAnnounce();
  return (
    <>
      <button type="button" onClick={() => announce('Saved')}>
        Save
      </button>
      <button type="button" onClick={() => announce('Sent')}>
        Send
      </button>
      <button type="button" onClick={() => announce('Connection lost', 'assertive')}>
        Disconnect
      </button>
    </>
  );
}

/** The texts of the live regions with this role; the app never fills two of them at once. */
function spokenIn(role: 'status' | 'alert') {
  return screen
    .getAllByRole(role)
    .map((region) => region.textContent)
    .filter((text) => text !== '');
}

function renderAnnouncer() {
  return render(
    <AnnouncerProvider>
      <AnnounceButtons />
    </AnnouncerProvider>,
  );
}

describe('AnnouncerProvider', () => {
  it('announces a message in the polite region', async () => {
    const user = userEvent.setup();
    renderAnnouncer();

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(spokenIn('status')).toEqual(['Saved']));
    expect(spokenIn('alert')).toEqual([]);
  });

  it('announces the same message again in the other region, so that its text changes', async () => {
    const user = userEvent.setup();
    renderAnnouncer();
    const regions = screen.getAllByRole('status');
    const textOf = () => regions.map((region) => region.textContent);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(textOf()).toEqual(['Saved', '']));
    // The region is empty only until the next frame, and a slow click can outlast a frame: hold
    // the frame and run it by hand.
    const frames: FrameRequestCallback[] = [];
    const requestFrame = jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => frames.push(callback));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    requestFrame.mockRestore();

    expect(textOf()).toEqual(['', '']);
    expect(frames).toHaveLength(1);
    frames.forEach((frame) => frame(performance.now()));
    expect(textOf()).toEqual(['', 'Saved']);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(textOf()).toEqual(['Saved', '']));
  });

  it('announces only the last of two messages of one frame', async () => {
    const user = userEvent.setup();
    renderAnnouncer();
    const frames = new Map<number, FrameRequestCallback>();
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.set(frames.size + 1, callback);
      return frames.size;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => void frames.delete(id));

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    frames.forEach((frame) => frame(performance.now()));
    jest.restoreAllMocks();

    expect(spokenIn('status')).toEqual(['Sent']);
  });

  it('announces an assertive message in the assertive region', async () => {
    const user = userEvent.setup();
    renderAnnouncer();

    await user.click(screen.getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => expect(spokenIn('alert')).toEqual(['Connection lost']));
    expect(spokenIn('status')).toEqual([]);
  });

  it('keeps the regions out of aria-hidden: each has an explicit aria-live', () => {
    renderAnnouncer();

    for (const region of screen.getAllByRole('status')) {
      expect(region).toHaveAttribute('aria-live', 'polite');
    }
    for (const region of screen.getAllByRole('alert')) {
      expect(region).toHaveAttribute('aria-live', 'assertive');
    }
  });

  it('has no axe violations', async () => {
    const { container } = renderAnnouncer();

    expect(await axe(container)).toHaveNoViolations();
  });
});
