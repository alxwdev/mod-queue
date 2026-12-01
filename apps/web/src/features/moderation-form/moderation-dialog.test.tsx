import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, HttpResponse } from 'msw';
import { useState } from 'react';
import { buildQueueItem, buildQueuePage } from '@/test/fixtures/queue';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ModerationDialog } from './moderation-dialog';

const api = graphql.link('/api/graphql');

const SPAM_TEMPLATE = 'Hi {{username}}, your content in {{community}} was removed: {{reason}}.';

// Longer than the timeouts in which RHF moves the focus and the announcer writes its text.
const SETTLE_MS = 100;

const threeItems = buildQueuePage(3).edges.map((edge) => edge.node);

type DialogProps = React.ComponentProps<typeof ModerationDialog>;

/** Renders the dialog as a screen does: it closes when the dialog asks for it. */
function DialogHarness({ onOpenChange, ...props }: Omit<DialogProps, 'open' | 'onCloseAutoFocus'>) {
  const [open, setOpen] = useState(true);
  return (
    <ModerationDialog
      {...props}
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        setOpen(nextOpen);
      }}
      onCloseAutoFocus={() => {}}
    />
  );
}

/** Renders the dialog and waits for its reasons. */
async function renderDialog({
  mode = 'remove',
  targets = [buildQueueItem()],
}: Partial<Pick<DialogProps, 'mode' | 'targets'>> = {}) {
  const onOpenChange = jest.fn();
  const onSubmitted = jest.fn();
  const user = userEvent.setup();
  renderWithProviders(
    <DialogHarness
      mode={mode}
      targets={targets}
      onOpenChange={onOpenChange}
      onSubmitted={onSubmitted}
    />,
  );
  await screen.findByRole('radiogroup', { name: 'Reason' });
  return { user, onOpenChange, onSubmitted };
}

function radio(name: string) {
  return screen.getByRole('radio', { name });
}

function messageBox() {
  return screen.getByRole('textbox', { name: 'Message' });
}

function notifySwitch() {
  return screen.getByRole('switch', { name: 'Send a message to the user' });
}

function confirmCheckbox() {
  return screen.queryByRole('checkbox', { name: 'I understand this ban is permanent' });
}

function preview() {
  return screen.getByRole('region', { name: 'Message preview' });
}

/** The alerts of the announcer that have the text `text`. */
function alertsWith(text: string) {
  return screen
    .queryAllByRole('alert', { hidden: true })
    .filter((region) => region.textContent === text);
}

/** Replaces the message. `paste` takes the braces as they are; `type` reads them as keys. */
async function setMessage(user: ReturnType<typeof userEvent.setup>, message: string) {
  await user.clear(messageBox());
  if (message !== '') await user.paste(message);
}

describe('ModerationDialog', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('labels', () => {
    it.each([
      ['Remove 1 item', 'remove' as const, [buildQueueItem()]],
      ['Remove 3 items', 'remove' as const, threeItems],
      ['Ban user_1', 'ban' as const, [buildQueueItem()]],
      ['Ban 3 authors', 'ban' as const, threeItems],
      [
        'Ban user_1',
        'ban' as const,
        [buildQueueItem(), buildQueueItem({ id: 'content-00009', title: 'Another post' })],
      ],
    ])('says "%s" for %s', async (label, mode, targets) => {
      await renderDialog({ mode, targets });

      expect(screen.getByRole('dialog', { name: label })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: label })).toBeEnabled();
    });
  });

  describe('fields', () => {
    it('offers the active reasons with an excerpt of their templates, none chosen', async () => {
      await renderDialog();

      const group = screen.getByRole('radiogroup', { name: 'Reason' });
      const reasons = within(group).getAllByRole('radio');
      expect(reasons).toHaveLength(3);
      expect(radio('Spam')).toHaveAccessibleDescription(SPAM_TEMPLATE);
      for (const reason of reasons) expect(reason).not.toBeChecked();
    });

    it('focuses the first reason on open', async () => {
      await renderDialog();

      await waitFor(() => expect(radio('Spam')).toHaveFocus());
      // An arrow key chooses, the focus alone does not.
      expect(radio('Spam')).not.toBeChecked();
    });

    it('has the ban duration only in ban mode', async () => {
      await renderDialog({ mode: 'remove' });

      expect(screen.queryByRole('radiogroup', { name: 'Ban duration' })).not.toBeInTheDocument();
    });

    it('offers five ban durations and starts with the shortest', async () => {
      await renderDialog({ mode: 'ban' });

      const group = screen.getByRole('radiogroup', { name: 'Ban duration' });
      expect(within(group).getAllByRole('radio')).toHaveLength(5);
      for (const name of ['3 days', '7 days', '30 days', 'Permanent']) {
        expect(within(group).getByRole('radio', { name })).not.toBeChecked();
      }
      expect(within(group).getByRole('radio', { name: '1 day' })).toBeChecked();
    });

    it('asks to confirm only a permanent ban', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      expect(confirmCheckbox()).not.toBeInTheDocument();

      await user.click(radio('Permanent'));
      expect(confirmCheckbox()).toBeInTheDocument();

      await user.click(radio('7 days'));
      expect(confirmCheckbox()).not.toBeInTheDocument();
    });

    it('asks again after the moderator chose another duration', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Permanent'));
      await user.click(confirmCheckbox()!);
      expect(confirmCheckbox()).toBeChecked();

      await user.click(radio('7 days'));
      await user.click(radio('Permanent'));

      expect(confirmCheckbox()).not.toBeChecked();
    });

    it('hides the message and its preview while no message is sent, and keeps the text', async () => {
      const { user } = await renderDialog();
      expect(notifySwitch()).toBeChecked();
      await setMessage(user, 'My own words.');

      await user.click(notifySwitch());

      expect(screen.queryByRole('textbox', { name: 'Message' })).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Message preview' })).not.toBeInTheDocument();

      await user.click(notifySwitch());

      expect(messageBox()).toHaveValue('My own words.');
    });

    // NVDA reads a description that changes, so the counter is not a part of it.
    it('counts the characters of the message, and describes it only by the limit', async () => {
      const { user } = await renderDialog();
      expect(screen.getByText('0 of 1,000 characters')).toBeInTheDocument();
      expect(messageBox()).toHaveAccessibleDescription('Up to 1,000 characters');

      await setMessage(user, '  Ten chars. ');

      const counter = screen.getByText('10 of 1,000 characters');
      expect(counter).not.toHaveAttribute('aria-live');
      expect(counter).not.toHaveAttribute('role');
      expect(messageBox()).toHaveAccessibleDescription('Up to 1,000 characters');
    });
  });

  // The fields in the order of the screen (task 9.2), then the submit button of the footer.
  describe('tab order', () => {
    it('goes through the fields of a removal and ends on the submit button', async () => {
      const { user } = await renderDialog();
      await waitFor(() => expect(radio('Spam')).toHaveFocus());

      await user.tab();
      expect(notifySwitch()).toHaveFocus();
      await user.tab();
      expect(messageBox()).toHaveFocus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'Remove 1 item' })).toHaveFocus();
    });

    it('goes through the fields of a permanent ban and ends on the submit button', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Permanent'));
      act(() => radio('Spam').focus());

      await user.tab();
      expect(radio('Permanent')).toHaveFocus();
      await user.tab();
      expect(confirmCheckbox()).toHaveFocus();
      await user.tab();
      expect(notifySwitch()).toHaveFocus();
      await user.tab();
      expect(messageBox()).toHaveFocus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'Ban user_1' })).toHaveFocus();
    });

    it('goes back through the fields, and from the first one to Close and submit', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      await waitFor(() => expect(radio('Spam')).toHaveFocus());

      await user.tab({ shift: true });
      expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
      await user.tab({ shift: true });
      expect(screen.getByRole('button', { name: 'Ban user_1' })).toHaveFocus();
      await user.tab({ shift: true });
      expect(messageBox()).toHaveFocus();
      await user.tab({ shift: true });
      expect(notifySwitch()).toHaveFocus();
      await user.tab({ shift: true });
      expect(radio('1 day')).toHaveFocus();
      await user.tab({ shift: true });
      expect(radio('Spam')).toHaveFocus();
    });

    it('leaves out the fields that are not on screen', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      await user.click(notifySwitch());
      act(() => radio('Spam').focus());

      await user.tab();
      expect(radio('1 day')).toHaveFocus();
      await user.tab();
      expect(notifySwitch()).toHaveFocus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'Ban user_1' })).toHaveFocus();
    });
  });

  describe('template', () => {
    it('fills the message from the chosen reason until the moderator edits it', async () => {
      const { user } = await renderDialog();
      expect(messageBox()).toHaveValue('');

      await user.click(radio('Spam'));
      expect(messageBox()).toHaveValue(SPAM_TEMPLATE);

      await user.click(radio('Off-topic'));
      expect(messageBox()).toHaveValue('This does not fit {{community}}.');

      await user.type(messageBox(), ' Bye.');
      await user.click(radio('Spam'));
      expect(messageBox()).toHaveValue('This does not fit {{community}}. Bye.');
    });

    it('keeps a message that the moderator emptied', async () => {
      const { user } = await renderDialog();
      await user.click(radio('Spam'));
      await setMessage(user, '');

      await user.click(radio('Off-topic'));

      expect(messageBox()).toHaveValue('');
    });

    it('keeps a message that the moderator wrote before choosing a reason', async () => {
      const { user } = await renderDialog();
      await setMessage(user, 'My own words.');

      await user.click(radio('Spam'));

      expect(messageBox()).toHaveValue('My own words.');
    });

    it('fills the message while it is hidden', async () => {
      const { user } = await renderDialog();
      await user.click(notifySwitch());
      await user.click(radio('Spam'));

      await user.click(notifySwitch());

      expect(messageBox()).toHaveValue(SPAM_TEMPLATE);
    });

    it('takes away the error of the message that it replaces', async () => {
      const { user } = await renderDialog();
      await user.click(messageBox());
      await user.tab();
      expect(
        await screen.findByText('Enter a message of at least 10 characters.'),
      ).toBeInTheDocument();

      await user.click(radio('Spam'));

      expect(
        screen.queryByText('Enter a message of at least 10 characters.'),
      ).not.toBeInTheDocument();
      expect(messageBox()).not.toBeInvalid();
    });
  });

  describe('preview', () => {
    it('fills the placeholders with the item, its author and the reason', async () => {
      const { user } = await renderDialog();

      await user.click(radio('Spam'));

      expect(preview()).toHaveTextContent(
        'Hi user_1, your content in Budget Travel was removed: Spam.',
      );
      expect(preview()).toHaveAttribute('aria-live', 'off');
      expect(preview()).not.toHaveTextContent('Placeholders are filled in for each author.');
    });

    it('follows the message', async () => {
      const { user } = await renderDialog();

      await setMessage(user, 'Dear {{username}}, please stop.');

      expect(preview()).toHaveTextContent('Dear user_1, please stop.');
    });

    it('leaves {{reason}} until a reason is chosen', async () => {
      const { user } = await renderDialog();

      await setMessage(user, 'Because: {{reason}}.');

      expect(preview()).toHaveTextContent('Because: {{reason}}.');
    });

    it('fills the duration of the ban', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Harassment'));
      expect(preview()).toHaveTextContent('the length of your ban: 1 day.');

      await user.click(radio('30 days'));
      expect(preview()).toHaveTextContent('the length of your ban: 30 days.');

      await user.click(radio('Permanent'));
      expect(preview()).toHaveTextContent('the length of your ban: permanent.');
    });

    it('leaves {{duration}} as it is in remove mode, like the API', async () => {
      const { user } = await renderDialog();

      await user.click(radio('Harassment'));

      expect(preview()).toHaveTextContent('the length of your ban: {{duration}}.');
    });

    it('shows the first of several items and says that each author gets their own', async () => {
      const { user } = await renderDialog({ targets: threeItems });

      await user.click(radio('Spam'));

      expect(preview()).toHaveTextContent('Hi user_1,');
      expect(preview()).toHaveTextContent('Placeholders are filled in for each author.');
    });
  });

  describe('validation', () => {
    it('needs a reason, and moves the focus to the reasons', async () => {
      const { user, onSubmitted, onOpenChange } = await renderDialog();
      await setMessage(user, 'A long enough message.');

      await user.click(screen.getByRole('button', { name: 'Remove 1 item' }));

      expect(await screen.findByText('Choose a reason')).toBeInTheDocument();
      const group = screen.getByRole('radiogroup', { name: 'Reason' });
      expect(group).toHaveAttribute('aria-invalid', 'true');
      expect(group).toHaveAccessibleDescription('Choose a reason');
      expect(radio('Spam')).toHaveFocus();
      expect(onSubmitted).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();

      await user.click(radio('Off-topic'));

      await waitFor(() => expect(screen.queryByText('Choose a reason')).not.toBeInTheDocument());
      expect(group).not.toHaveAttribute('aria-invalid', 'true');
    });

    it.each([
      ['Too short', 'Enter a message of at least 10 characters.'],
      ['x'.repeat(1001), 'Shorten the message to 1000 characters or fewer.'],
      ['Hi {{user}}, welcome back.', 'Unknown placeholder {{user}}'],
    ])('rejects the message "%.12s…"', async (message, error) => {
      const { user, onSubmitted } = await renderDialog();
      await user.click(radio('Spam'));
      await setMessage(user, message);

      await user.click(screen.getByRole('button', { name: 'Remove 1 item' }));

      expect(await screen.findByText(error)).toBeInTheDocument();
      expect(messageBox()).toBeInvalid();
      expect(messageBox()).toHaveAccessibleDescription(expect.stringContaining(error));
      expect(messageBox()).toHaveFocus();
      expect(onSubmitted).not.toHaveBeenCalled();
    });

    it('checks the message when the moderator leaves it', async () => {
      const { user } = await renderDialog();
      await setMessage(user, 'Too short');
      expect(
        screen.queryByText('Enter a message of at least 10 characters.'),
      ).not.toBeInTheDocument();

      await user.tab();

      expect(
        await screen.findByText('Enter a message of at least 10 characters.'),
      ).toBeInTheDocument();
    });

    // The focus does not move then, so a screen reader says nothing by itself.
    it('announces the error on submit when the focus is at the invalid field already', async () => {
      const { user } = await renderDialog();
      await waitFor(() => expect(radio('Spam')).toHaveFocus());

      await user.keyboard('{Control>}{Enter}{/Control}');

      await waitFor(() => expect(alertsWith('Choose a reason')).toHaveLength(1));
      expect(radio('Spam')).toHaveFocus();
    });

    it('announces the error again on the next submit', async () => {
      const { user } = await renderDialog();
      await user.click(radio('Spam'));
      await setMessage(user, 'Short');
      await user.keyboard('{Control>}{Enter}{/Control}');
      const text = 'Enter a message of at least 10 characters.';
      await waitFor(() => expect(alertsWith(text)).toHaveLength(1));
      const [firstAlert] = alertsWith(text);

      await user.keyboard('{Control>}{Enter}{/Control}');

      // Both regions are empty until the next frame: wait for the text in the other region, not for
      // the first region to be cleared.
      const otherAlerts = () => alertsWith(text).filter((region) => region !== firstAlert);
      await waitFor(() => expect(otherAlerts()).toHaveLength(1));
      expect(alertsWith(text)).toHaveLength(1);
    });

    it('announces no error on submit when the focus moves to the invalid field', async () => {
      const { user } = await renderDialog();
      await setMessage(user, 'A long enough message.');

      await user.keyboard('{Control>}{Enter}{/Control}');

      await screen.findByText('Choose a reason');
      await waitFor(() => expect(radio('Spam')).toHaveFocus());
      await act(() => delay(SETTLE_MS));
      expect(alertsWith('Choose a reason')).toHaveLength(0);
    });

    it('shows no error at the reasons before the form is sent', async () => {
      const { user } = await renderDialog();
      await waitFor(() => expect(radio('Spam')).toHaveFocus());

      await user.click(notifySwitch());
      await act(() => delay(50));

      expect(screen.queryByText('Choose a reason')).not.toBeInTheDocument();
    });

    it('needs the confirmation of a permanent ban', async () => {
      const { user, onSubmitted } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Spam'));
      await user.click(radio('Permanent'));

      await user.click(screen.getByRole('button', { name: 'Ban user_1' }));

      expect(await screen.findByText('Confirm that the ban is permanent.')).toBeInTheDocument();
      expect(confirmCheckbox()).toBeInvalid();
      expect(confirmCheckbox()).toHaveAccessibleDescription('Confirm that the ban is permanent.');
      expect(confirmCheckbox()).toHaveFocus();
      expect(onSubmitted).not.toHaveBeenCalled();

      await user.click(confirmCheckbox()!);

      await waitFor(() =>
        expect(screen.queryByText('Confirm that the ban is permanent.')).not.toBeInTheDocument(),
      );
    });

    it('does not keep the confirmation error for the next permanent choice', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Spam'));
      await user.click(radio('Permanent'));
      await user.click(screen.getByRole('button', { name: 'Ban user_1' }));
      await screen.findByText('Confirm that the ban is permanent.');

      await user.click(radio('7 days'));
      await user.click(radio('Permanent'));

      expect(screen.queryByText('Confirm that the ban is permanent.')).not.toBeInTheDocument();
    });

    it('focuses the first invalid field in the order of the fields', async () => {
      const { user } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Permanent'));
      await setMessage(user, 'Too short');
      const submit = screen.getByRole('button', { name: 'Ban user_1' });

      // The reason, the confirmation and the message are invalid.
      await user.click(submit);
      await waitFor(() => expect(radio('Spam')).toHaveFocus());

      // The confirmation came into the form after the message, but it is above it.
      await user.click(radio('Spam'));
      await user.click(submit);
      await waitFor(() => expect(confirmCheckbox()).toHaveFocus());

      await user.click(confirmCheckbox()!);
      await user.click(submit);
      await waitFor(() => expect(messageBox()).toHaveFocus());
    });
  });

  describe('submit', () => {
    it('closes, then gives the values of a removal with the trimmed message', async () => {
      const { user, onSubmitted, onOpenChange } = await renderDialog();
      await user.click(radio('Spam'));
      await setMessage(user, '  Please read the rules.  ');

      await user.click(screen.getByRole('button', { name: 'Remove 1 item' }));

      await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1));
      expect(onSubmitted).toHaveBeenCalledWith({
        action: 'remove',
        removalReasonId: 'reason-spam',
        notifyUser: true,
        messageToUser: 'Please read the rules.',
      });
      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(onOpenChange.mock.invocationCallOrder[0]).toBeLessThan(
        onSubmitted.mock.invocationCallOrder[0]!,
      );
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('gives the values of a timed ban', async () => {
      const { user, onSubmitted } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Spam'));
      await user.click(radio('7 days'));
      await user.click(notifySwitch());

      await user.click(screen.getByRole('button', { name: 'Ban user_1' }));

      await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1));
      expect(onSubmitted.mock.calls[0]).toMatchObject([
        { action: 'ban', removalReasonId: 'reason-spam', duration: '7', notifyUser: false },
      ]);
    });

    it('gives the values of a confirmed permanent ban', async () => {
      const { user, onSubmitted } = await renderDialog({ mode: 'ban' });
      await user.click(radio('Spam'));
      await user.click(radio('Permanent'));
      await user.click(confirmCheckbox()!);

      await user.click(screen.getByRole('button', { name: 'Ban user_1' }));

      await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1));
      expect(onSubmitted.mock.calls[0]).toMatchObject([
        { action: 'ban', duration: 'permanent', confirmPermanent: true, notifyUser: true },
      ]);
    });

    it.each([
      ['Ctrl+Enter in the message', '{Control>}{Enter}{/Control}', () => messageBox()],
      ['Cmd+Enter in the message', '{Meta>}{Enter}{/Meta}', () => messageBox()],
      ['Ctrl+Enter on a reason', '{Control>}{Enter}{/Control}', () => radio('Spam')],
      ['Ctrl+Enter on the switch', '{Control>}{Enter}{/Control}', () => notifySwitch()],
      [
        'Ctrl+Enter on the submit button',
        '{Control>}{Enter}{/Control}',
        () => screen.getByRole('button', { name: 'Remove 1 item' }),
      ],
      [
        'Ctrl+Enter on Close',
        '{Control>}{Enter}{/Control}',
        () => screen.getByRole('button', { name: 'Close' }),
      ],
    ])('submits once with %s', async (_name, keys, target) => {
      const { user, onSubmitted } = await renderDialog();
      await user.click(radio('Spam'));
      act(() => target().focus());

      await user.keyboard(keys);

      await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1));
      expect(onSubmitted.mock.calls[0]).toMatchObject([
        { notifyUser: true, messageToUser: SPAM_TEMPLATE },
      ]);
    });

    it('Ctrl+Enter does not press the focused button too', async () => {
      await renderDialog();

      // Not `user.keyboard`: it presses no button while Ctrl is down. `false`: the default action is
      // prevented.
      const close = screen.getByRole('button', { name: 'Close' });
      expect(fireEvent.keyDown(close, { key: 'Enter', ctrlKey: true })).toBe(false);

      expect(await screen.findByText('Choose a reason')).toBeInTheDocument();
    });

    it('does not submit with Enter alone or with a held Ctrl+Enter', async () => {
      const { user, onSubmitted } = await renderDialog();
      await user.click(radio('Spam'));

      act(() => radio('Spam').focus());
      await user.keyboard('{Enter}');
      fireEvent.keyDown(messageBox(), { key: 'Enter', ctrlKey: true, repeat: true });
      await act(() => delay(50));

      expect(onSubmitted).not.toHaveBeenCalled();
    });

    it('does not send the form again while the dialog fades out', async () => {
      // jsdom has no animations, so Radix removes a closed dialog at once. With an animation name
      // that depends on the state it waits for the end of the animation, as in a browser.
      const getComputedStyle = window.getComputedStyle.bind(window);
      jest.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
        const style = getComputedStyle(element, pseudo);
        // Radix keeps the live style object and reads the name later.
        return new Proxy(style, {
          get: (target, key) => {
            const state = element.getAttribute('data-state');
            if (key === 'animationName' && state !== null) return `fade-${state}`;
            return Reflect.get(target, key, target) as unknown;
          },
        });
      });
      const { user, onSubmitted } = await renderDialog();
      await user.click(radio('Spam'));
      act(() => messageBox().focus());

      await user.keyboard('{Control>}{Enter}{/Control}');
      await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1));
      const dialog = screen.getByRole('dialog', { hidden: true });
      expect(dialog).toHaveAttribute('data-state', 'closed');
      // The form fades out with the dialog.
      expect(within(dialog).getByRole('radio', { name: 'Spam', hidden: true })).toBeChecked();

      await user.keyboard('{Control>}{Enter}{/Control}');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove 1 item', hidden: true }));
      await act(() => delay(50));

      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
  });

  describe('reasons', () => {
    it('waits for the reasons, then focuses the first one', async () => {
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        // A resolver that returns nothing passes the request on to the default handler.
        api.query('RemovalReasons', async () => {
          await held;
        }),
      );
      const user = userEvent.setup();
      renderWithProviders(
        <DialogHarness
          mode="remove"
          targets={[buildQueueItem()]}
          onOpenChange={() => {}}
          onSubmitted={() => {}}
        />,
      );

      expect(screen.getByText('Loading the removal reasons')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Remove 1 item' })).toBeDisabled();
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();
      await user.keyboard('{Control>}{Enter}{/Control}');

      release();
      await screen.findByRole('radiogroup', { name: 'Reason' });

      await waitFor(() => expect(radio('Spam')).toHaveFocus());
      expect(screen.getByRole('button', { name: 'Remove 1 item' })).toBeEnabled();
    });

    it('says when the reasons do not load, and loads them again on Retry', async () => {
      server.use(
        api.query(
          'RemovalReasons',
          () => HttpResponse.json({ errors: [{ message: 'Unexpected error.' }] }),
          { once: true },
        ),
      );
      const user = userEvent.setup();
      renderWithProviders(
        <DialogHarness
          mode="remove"
          targets={[buildQueueItem()]}
          onOpenChange={() => {}}
          onSubmitted={() => {}}
        />,
      );

      expect(
        await screen.findByRole('heading', { name: "Couldn't load the removal reasons" }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Remove 1 item' })).toBeDisabled();

      await user.click(screen.getByRole('button', { name: 'Retry' }));

      expect(await screen.findByRole('radiogroup', { name: 'Reason' })).toBeInTheDocument();
    });

    it('says what to do when there are no active reasons', async () => {
      server.use(
        api.query('RemovalReasons', () => HttpResponse.json({ data: { removalReasons: [] } })),
      );
      renderWithProviders(
        <DialogHarness
          mode="ban"
          targets={[buildQueueItem()]}
          onOpenChange={() => {}}
          onSubmitted={() => {}}
        />,
      );

      expect(
        await screen.findByText(
          'There are no removal reasons. Add one on the Removal reasons page.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ban user_1' })).toBeDisabled();
    });
  });

  it('closes with Esc and sends nothing', async () => {
    const { user, onOpenChange, onSubmitted } = await renderDialog();
    await user.click(radio('Spam'));

    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSubmitted).not.toHaveBeenCalled();
  });

  it.each(['remove', 'ban'] as const)('has no axe violations (%s)', async (mode) => {
    const { user } = await renderDialog({ mode, targets: threeItems });
    if (mode === 'ban') await user.click(radio('Permanent'));
    await setMessage(user, 'Too short');
    expect(await axe(document.body)).toHaveNoViolations();

    // With every error on screen.
    await user.keyboard('{Control>}{Enter}{/Control}');
    await screen.findByText('Choose a reason');
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
