import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { delay, graphql, http, HttpResponse } from 'msw';
import { useState } from 'react';
import { ModerationDialog } from '@/features/moderation-form/moderation-dialog';
import { buildQueueItem } from '@/test/fixtures/queue';
import { REMOVAL_REASONS } from '@/test/fixtures/removal-reasons';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ReasonsScreen } from './reasons-screen';

// Jest runs no App Router; the mock reads the address at each render, so a test calls rerender()
// after a URL change (see use-url-state.test.tsx).
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const api = graphql.link('/api/graphql');

const SPAM_TEMPLATE = 'Hi {{username}}, your content in {{community}} was removed: {{reason}}.';
const NEW_TEMPLATE = 'Please read the rules of {{community}}.';

const SHORT_TITLE = 'Enter a title of at least 3 characters.';
const SHORT_MESSAGE = 'Enter a message of at least 10 characters.';
const SAVE_ERROR = "Couldn't save the reason. Check your connection, then try again.";

// Longer than the timeouts in which Radix moves the focus.
const SETTLE_MS = 50;

const serverError = {
  errors: [{ message: 'Unexpected error.', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
};
const notFoundError = {
  errors: [{ message: 'This item does not exist.', extensions: { code: 'NOT_FOUND' } }],
};

type User = ReturnType<typeof userEvent.setup>;

/** Records each request; the handlers of the test, else the default ones, answer it. */
function recordRequests() {
  const requests: { operationName: string; variables: Record<string, unknown> }[] = [];
  // A resolver that returns nothing passes the request on.
  server.use(
    api.operation(({ operationName, variables }) => {
      requests.push({ operationName, variables });
    }),
  );
  return {
    variablesOf: (operationName: string) =>
      requests
        .filter((request) => request.operationName === operationName)
        .map((request) => request.variables),
  };
}

/** Holds the requests of an operation until `release()`. */
function hold(operation: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    api.operation(async ({ operationName }) => {
      if (operationName === operation) await held;
    }),
  );
  return { release };
}

function serveReasons(reasons: typeof REMOVAL_REASONS) {
  server.use(
    api.query('RemovalReasons', () => HttpResponse.json({ data: { removalReasons: reasons } })),
  );
}

/** Renders the screen and waits for its reasons. */
async function renderScreen(route = '/reasons') {
  const user = userEvent.setup();
  const view = renderWithProviders(<ReasonsScreen />, { route });
  await screen.findByRole('list', { name: 'Removal reasons' });
  return { user, rerender: () => view.rerender(<ReasonsScreen />) };
}

// While a dialog is open, Radix hides the rest of the page from the accessibility tree.
function list() {
  return screen.getByRole('list', { name: 'Removal reasons', hidden: true });
}

/** The titles of the cards, in list order. */
function cardTitles() {
  return within(list())
    .getAllByRole('heading', { level: 2, hidden: true })
    .map((heading) => heading.textContent);
}

function cardHeading(title: string) {
  return within(list()).getByRole('heading', { level: 2, name: title, hidden: true });
}

function card(title: string) {
  const item = within(list())
    .getAllByRole('listitem', { hidden: true })
    .find((each) => within(each).queryByRole('heading', { name: title, hidden: true }));
  if (!item) throw new Error(`No card with the title "${title}".`);
  return item;
}

function archivedSwitch() {
  return screen.getByRole('switch', { name: 'Show archived', hidden: true });
}

function newButton() {
  return screen.getByRole('button', { name: 'New reason', hidden: true });
}

function titleBox() {
  return screen.getByRole('textbox', { name: 'Title' });
}

function messageBox() {
  return screen.getByRole('textbox', { name: 'Message template' });
}

function preview() {
  return screen.getByRole('region', { name: 'Message preview' });
}

async function openNew(user: User) {
  await user.click(newButton());
  return screen.findByRole('dialog', { name: 'New reason' });
}

async function openEdit(user: User, title: string) {
  await user.click(screen.getByRole('button', { name: `Edit ${title}` }));
  return screen.findByRole('dialog', { name: 'Edit reason' });
}

async function openArchive(user: User, title: string) {
  await user.click(screen.getByRole('button', { name: `Archive ${title}` }));
  return screen.findByRole('alertdialog', { name: `Archive “${title}”?` });
}

async function confirmArchive(user: User, title: string) {
  const dialog = await openArchive(user, title);
  await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
}

/** Fills in the form. `paste` takes the braces as they are; `type` reads them as keys. */
async function fillIn(user: User, title: string, message: string) {
  await user.clear(titleBox());
  if (title !== '') await user.paste(title);
  await user.clear(messageBox());
  if (message !== '') await user.paste(message);
}

async function submit(user: User, name: 'Create reason' | 'Save') {
  await user.click(screen.getByRole('button', { name }));
}

async function expectClosed() {
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

/** The toast whose title is `title`, if one is open: each toast is a list item. */
function queryToast(title: string) {
  return screen
    .queryAllByRole('listitem', { hidden: true })
    .find((item) => within(item).queryByText(title));
}

async function findToast(title: string) {
  return waitFor(() => {
    const toast = queryToast(title);
    if (!toast) throw new Error(`No toast with the text "${title}".`);
    return toast;
  });
}

describe('ReasonsScreen', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  describe('list', () => {
    it('shows the header at once, and the loading state until the reasons arrive', async () => {
      renderWithProviders(<ReasonsScreen />, { route: '/reasons' });

      expect(
        screen.getByRole('heading', { level: 1, name: 'Removal reasons' }),
      ).toBeInTheDocument();
      expect(newButton()).toBeEnabled();
      // The announcer of the providers has status regions too.
      expect(screen.getByText('Loading the removal reasons')).toHaveAttribute('role', 'status');

      await screen.findByRole('list', { name: 'Removal reasons' });
      expect(screen.queryByText('Loading the removal reasons')).not.toBeInTheDocument();
    });

    it('shows a card for each active reason, in the order of the API', async () => {
      const requests = recordRequests();
      await renderScreen();

      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);
      const spam = card('Spam');
      expect(within(spam).getByText(SPAM_TEMPLATE)).toBeInTheDocument();
      expect(within(spam).getByRole('button', { name: 'Edit Spam' })).toBeInTheDocument();
      expect(within(spam).getByRole('button', { name: 'Archive Spam' })).toBeInTheDocument();
      expect(within(spam).queryByText('Archived')).not.toBeInTheDocument();
      expect(archivedSwitch()).not.toBeChecked();
      expect(requests.variablesOf('RemovalReasons')).toEqual([{ includeArchived: false }]);
    });

    it('says what to do when there are no reasons', async () => {
      serveReasons([]);
      renderWithProviders(<ReasonsScreen />, { route: '/reasons' });

      expect(
        await screen.findByRole('heading', { level: 2, name: 'No removal reasons' }),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Moderators need a reason to remove a report. Add one with New reason.'),
      ).toBeInTheDocument();
    });

    it('shows the error state, and Retry loads the reasons', async () => {
      server.use(api.query('RemovalReasons', () => HttpResponse.json(serverError), { once: true }));
      const user = userEvent.setup();
      renderWithProviders(<ReasonsScreen />, { route: '/reasons' });

      expect(
        await screen.findByRole('heading', { level: 2, name: "Couldn't load the removal reasons" }),
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Retry' }));

      await screen.findByRole('list', { name: 'Removal reasons' });
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);
    });
  });

  describe('Show archived', () => {
    it('updates the URL and the variables, and adds the archived reasons', async () => {
      const requests = recordRequests();
      const { user, rerender } = await renderScreen();
      const historyLength = window.history.length;

      await user.click(archivedSwitch());
      rerender();

      expect(window.location.search).toBe('?archived=1');
      // Like a filter of the queue: Back takes it back.
      expect(window.history.length).toBe(historyLength + 1);
      expect(archivedSwitch()).toBeChecked();
      expect(archivedSwitch()).toHaveFocus();
      await waitFor(() =>
        expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment', 'Old rule']),
      );
      expect(requests.variablesOf('RemovalReasons').at(-1)).toEqual({ includeArchived: true });

      await user.click(archivedSwitch());
      rerender();

      expect(window.location.search).toBe('');
      expect(archivedSwitch()).not.toBeChecked();
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);
    });

    it('keeps the active reasons on screen while the archived ones load', async () => {
      const { user, rerender } = await renderScreen();
      const { release } = hold('RemovalReasons');

      await user.click(archivedSwitch());
      rerender();

      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);
      release();
      await waitFor(() => expect(cardTitles()).toContain('Old rule'));
    });

    it('opens with the archived reasons from a link', async () => {
      const requests = recordRequests();
      await renderScreen('/reasons?archived=1');

      expect(archivedSwitch()).toBeChecked();
      expect(requests.variablesOf('RemovalReasons')).toEqual([{ includeArchived: true }]);
      expect(cardTitles()).toContain('Old rule');
    });

    it('marks an archived reason, which can be edited but not archived again', async () => {
      await renderScreen('/reasons?archived=1');

      const archived = within(card('Old rule'));
      expect(archived.getByText('Archived')).toBeInTheDocument();
      expect(archived.getByRole('button', { name: 'Edit Old rule' })).toBeInTheDocument();
      expect(archived.queryByRole('button', { name: 'Archive Old rule' })).not.toBeInTheDocument();
      expect(within(card('Spam')).queryByText('Archived')).not.toBeInTheDocument();
    });
  });

  describe('new reason', () => {
    it('opens an empty form with the focus on the title', async () => {
      const { user } = await renderScreen();

      await openNew(user);

      await waitFor(() => expect(titleBox()).toHaveFocus());
      expect(titleBox()).toHaveValue('');
      expect(messageBox()).toHaveValue('');
    });

    it('tabs through the fields in their order on screen and ends on the submit button', async () => {
      const { user } = await renderScreen();
      await openNew(user);
      await waitFor(() => expect(titleBox()).toHaveFocus());

      await user.tab();
      expect(messageBox()).toHaveFocus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'Create reason' })).toHaveFocus();
    });

    it('lists the placeholders, also as the description of the message', async () => {
      const { user } = await renderScreen();
      await openNew(user);

      const help = screen.getByRole('list', { name: 'Placeholders' });
      expect(within(help).getAllByRole('listitem')).toHaveLength(4);
      for (const name of ['username', 'community', 'reason', 'duration']) {
        expect(within(help).getByText(`{{${name}}}`)).toBeInTheDocument();
        expect(messageBox()).toHaveAccessibleDescription(
          expect.stringContaining(`{{${name}}}`) as string,
        );
      }
    });

    it('previews the message with sample values while the moderator types', async () => {
      const { user } = await renderScreen();
      await openNew(user);
      expect(preview()).toHaveAttribute('aria-live', 'off');

      await fillIn(
        user,
        ' Spam links ',
        'Hi {{username}}, {{community}} bans you for {{duration}}: {{reason}}.',
      );

      expect(preview()).toHaveTextContent(
        'Hi sample_user, Home Gardening bans you for 7 days: Spam links.',
      );

      await user.clear(titleBox());

      // As in the remove dialog before a reason is chosen.
      expect(preview()).toHaveTextContent('{{reason}}');
    });

    it('creates the reason, and shows it at the end of the list without a refetch', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();
      await openNew(user);
      await fillIn(user, '  Spam links ', ` ${NEW_TEMPLATE}  `);

      await submit(user, 'Create reason');

      await expectClosed();
      expect(requests.variablesOf('CreateRemovalReason')).toEqual([
        { input: { title: 'Spam links', messageTemplate: NEW_TEMPLATE } },
      ]);
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment', 'Spam links']);
      expect(within(card('Spam links')).getByText(NEW_TEMPLATE)).toBeInTheDocument();
      expect(requests.variablesOf('RemovalReasons')).toHaveLength(1);
      await waitFor(() => expect(newButton()).toHaveFocus());
      expect(await findToast('Reason created')).toBeInTheDocument();
    });

    it('adds the reason to the list with the archived reasons too', async () => {
      const requests = recordRequests();
      const { user, rerender } = await renderScreen('/reasons?archived=1');
      await user.click(archivedSwitch());
      rerender();
      await waitFor(() => expect(cardTitles()).not.toContain('Old rule'));
      await openNew(user);
      await fillIn(user, 'Spam links', NEW_TEMPLATE);

      await submit(user, 'Create reason');

      await expectClosed();
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment', 'Spam links']);
      await user.click(archivedSwitch());
      rerender();
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment', 'Old rule', 'Spam links']);
      // One request for each list.
      expect(requests.variablesOf('RemovalReasons')).toHaveLength(2);
    });

    it('creates the first reason', async () => {
      serveReasons([]);
      const user = userEvent.setup();
      renderWithProviders(<ReasonsScreen />, { route: '/reasons' });
      await screen.findByRole('heading', { name: 'No removal reasons' });
      await openNew(user);
      await fillIn(user, 'Spam links', NEW_TEMPLATE);

      await submit(user, 'Create reason');

      await expectClosed();
      expect(cardTitles()).toEqual(['Spam links']);
    });

    it('offers the reason in the remove dialog at once', async () => {
      function ScreenThenDialog() {
        const [isInQueue, setIsInQueue] = useState(false);
        return isInQueue ? (
          <ModerationDialog
            open
            mode="remove"
            targets={[buildQueueItem()]}
            onOpenChange={() => {}}
            onSubmitted={() => {}}
            onCloseAutoFocus={() => {}}
          />
        ) : (
          <>
            <ReasonsScreen />
            <button onClick={() => setIsInQueue(true)}>Go to the queue</button>
          </>
        );
      }
      const user = userEvent.setup();
      renderWithProviders(<ScreenThenDialog />, { route: '/reasons' });
      await screen.findByRole('list', { name: 'Removal reasons' });
      await openNew(user);
      await fillIn(user, 'Spam links', NEW_TEMPLATE);
      await submit(user, 'Create reason');
      await expectClosed();

      // Never released: the dialog gets the reasons from the cache.
      hold('RemovalReasons');
      await user.click(screen.getByRole('button', { name: 'Go to the queue' }));

      await user.click(await screen.findByRole('radio', { name: 'Spam links' }));
      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue(NEW_TEMPLATE);
    });

    it('starts empty again after a cancel', async () => {
      const { user } = await renderScreen();
      await openNew(user);
      await fillIn(user, 'Spam links', 'Too short');
      await submit(user, 'Create reason');
      await screen.findByText(SHORT_MESSAGE);

      await user.keyboard('{Escape}');
      await expectClosed();
      await waitFor(() => expect(newButton()).toHaveFocus());
      await openNew(user);

      expect(titleBox()).toHaveValue('');
      expect(messageBox()).toHaveValue('');
      expect(screen.queryByText(SHORT_MESSAGE)).not.toBeInTheDocument();
    });
  });

  describe('validation', () => {
    it('shows the errors at the fields and focuses the first invalid one', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();
      await openNew(user);
      await fillIn(user, 'ab', 'Too short');

      await submit(user, 'Create reason');

      expect(await screen.findByText(SHORT_TITLE)).toBeInTheDocument();
      expect(titleBox()).toBeInvalid();
      expect(titleBox()).toHaveAccessibleDescription(SHORT_TITLE);
      expect(messageBox()).toBeInvalid();
      expect(messageBox()).toHaveAccessibleDescription(
        expect.stringContaining(SHORT_MESSAGE) as string,
      );
      expect(titleBox()).toHaveFocus();
      expect(requests.variablesOf('CreateRemovalReason')).toEqual([]);

      await fillIn(user, 'Spam links', 'Too short');
      await submit(user, 'Create reason');

      await waitFor(() => expect(messageBox()).toHaveFocus());
      expect(titleBox()).not.toBeInvalid();
      expect(requests.variablesOf('CreateRemovalReason')).toEqual([]);
    });

    it('checks a field when the moderator leaves it', async () => {
      const { user } = await renderScreen();
      await openNew(user);
      await user.type(titleBox(), 'ab');
      expect(screen.queryByText(SHORT_TITLE)).not.toBeInTheDocument();

      await user.tab();

      expect(await screen.findByText(SHORT_TITLE)).toBeInTheDocument();
    });

    it('shows the unknown placeholder error at the message', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();
      await openNew(user);
      await fillIn(user, 'Spam links', 'Hi {{user}}, welcome back.');

      await submit(user, 'Create reason');

      const error =
        'Remove the unknown placeholders {{user}}. You can use {{username}}, {{community}}, {{reason}}, {{duration}}.';
      expect(await screen.findByText(error)).toBeInTheDocument();
      expect(messageBox()).toBeInvalid();
      expect(messageBox()).toHaveAccessibleDescription(expect.stringContaining(error) as string);
      expect(messageBox()).toHaveFocus();
      expect(requests.variablesOf('CreateRemovalReason')).toEqual([]);
    });
  });

  describe('server errors', () => {
    function rejectFields(fieldErrors: Record<string, string[]>) {
      server.use(
        api.mutation(
          'CreateRemovalReason',
          () =>
            HttpResponse.json({
              errors: [
                {
                  message: 'Some fields are not valid. Correct them and try again.',
                  extensions: { code: 'BAD_USER_INPUT', fieldErrors },
                },
              ],
            }),
          { once: true },
        ),
      );
    }

    async function submitNew() {
      const { user } = await renderScreen();
      await openNew(user);
      await fillIn(user, 'Spam links', NEW_TEMPLATE);
      await submit(user, 'Create reason');
      return user;
    }

    it('shows the field errors of the server at the fields, and the next try can succeed', async () => {
      rejectFields({ title: ['This title exists.'], messageTemplate: ['Too rude.'] });
      const user = await submitNew();

      expect(await screen.findByText('This title exists.')).toBeInTheDocument();
      expect(titleBox()).toBeInvalid();
      expect(titleBox()).toHaveAccessibleDescription('This title exists.');
      expect(titleBox()).toHaveValue('Spam links');
      expect(messageBox()).toBeInvalid();
      expect(messageBox()).toHaveAccessibleDescription(
        expect.stringContaining('Too rude.') as string,
      );
      await waitFor(() => expect(titleBox()).toHaveFocus());
      expect(screen.queryByText(SAVE_ERROR)).not.toBeInTheDocument();
      expect(queryToast('Reason created')).toBeUndefined();

      await fillIn(user, 'Spam links 2', NEW_TEMPLATE);
      expect(screen.queryByText('This title exists.')).not.toBeInTheDocument();
      await submit(user, 'Create reason');

      await expectClosed();
      expect(cardTitles()).toContain('Spam links 2');
    });

    it('focuses the message when only the message is not valid', async () => {
      rejectFields({ messageTemplate: ['Too rude.'] });
      await submitNew();

      expect(await screen.findByText('Too rude.')).toBeInTheDocument();
      await waitFor(() => expect(messageBox()).toHaveFocus());
      expect(titleBox()).not.toBeInvalid();
    });

    it('shows an error in the dialog when the fields are not the ones of the form', async () => {
      rejectFields({ other: ['Not valid.'] });
      await submitNew();

      expect(await screen.findByText(SAVE_ERROR)).toHaveAttribute('role', 'alert');
    });

    it.each([
      ['an unexpected error', () => HttpResponse.json(serverError)],
      ['no connection', () => HttpResponse.error()],
    ])('keeps the form open after %s, and the next try can succeed', async (_name, respond) => {
      server.use(
        http.post('/api/graphql', async ({ request }) => {
          const body = (await request.clone().json()) as { operationName: string };
          return body.operationName === 'CreateRemovalReason' ? respond() : undefined;
        }),
      );
      const user = await submitNew();

      expect(await screen.findByText(SAVE_ERROR)).toHaveAttribute('role', 'alert');
      expect(titleBox()).toHaveValue('Spam links');
      expect(titleBox()).not.toBeInvalid();
      expect(messageBox()).toHaveValue(NEW_TEMPLATE);
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);

      server.resetHandlers();
      const { release } = hold('CreateRemovalReason');
      await submit(user, 'Create reason');
      await waitFor(() => expect(screen.queryByText(SAVE_ERROR)).not.toBeInTheDocument());
      release();

      await expectClosed();
      expect(cardTitles()).toContain('Spam links');
    });

    it('does not keep the error for the next reason', async () => {
      server.use(api.mutation('CreateRemovalReason', () => HttpResponse.json(serverError)));
      const user = await submitNew();
      await screen.findByText(SAVE_ERROR);

      await user.keyboard('{Escape}');
      await expectClosed();
      await openNew(user);

      expect(screen.queryByText(SAVE_ERROR)).not.toBeInTheDocument();
    });

    it('says so when the edited reason does not exist any more', async () => {
      server.use(api.mutation('UpdateRemovalReason', () => HttpResponse.json(notFoundError)));
      const { user } = await renderScreen();
      await openEdit(user, 'Spam');

      await submit(user, 'Save');

      expect(
        await screen.findByText('This reason does not exist any more. Reload the page.'),
      ).toHaveAttribute('role', 'alert');
    });
  });

  describe('while it saves', () => {
    it('stays open and sends the form once', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();
      await openNew(user);
      await fillIn(user, 'Spam links', NEW_TEMPLATE);
      const { release } = hold('CreateRemovalReason');

      await user.type(titleBox(), '{Enter}');
      const button = screen.getByRole('button', { name: 'Create reason' });
      await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
      await user.type(titleBox(), '{Enter}');
      await user.click(button);
      await user.keyboard('{Escape}');
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await act(() => delay(SETTLE_MS));

      expect(screen.getByRole('dialog', { name: 'New reason' })).toBeInTheDocument();
      release();
      await expectClosed();
      expect(requests.variablesOf('CreateRemovalReason')).toHaveLength(1);
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment', 'Spam links']);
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
      const requests = recordRequests();
      const { user } = await renderScreen();
      await openNew(user);
      await fillIn(user, 'Spam links', NEW_TEMPLATE);

      await submit(user, 'Create reason');
      await waitFor(() =>
        expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute(
          'data-state',
          'closed',
        ),
      );
      const dialog = screen.getByRole('dialog', { hidden: true });
      // The form fades out with the dialog.
      expect(within(dialog).getByRole('textbox', { name: 'Title', hidden: true })).toHaveValue(
        'Spam links',
      );
      fireEvent.click(within(dialog).getByRole('button', { name: 'Create reason', hidden: true }));
      await act(() => delay(SETTLE_MS));

      expect(requests.variablesOf('CreateRemovalReason')).toHaveLength(1);
    });
  });

  describe('edit', () => {
    it('opens the form with the values of the reason', async () => {
      const { user } = await renderScreen();

      await openEdit(user, 'Off-topic');

      await waitFor(() => expect(titleBox()).toHaveFocus());
      expect(titleBox()).toHaveValue('Off-topic');
      expect(messageBox()).toHaveValue('This does not fit {{community}}.');
      expect(preview()).toHaveTextContent('This does not fit Home Gardening.');
    });

    it('saves the reason and shows the new values in its card', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();
      await openEdit(user, 'Off-topic');
      await fillIn(user, ' Wrong community ', NEW_TEMPLATE);

      await submit(user, 'Save');

      await expectClosed();
      expect(requests.variablesOf('UpdateRemovalReason')).toEqual([
        {
          id: 'reason-off-topic',
          input: { title: 'Wrong community', messageTemplate: NEW_TEMPLATE },
        },
      ]);
      expect(cardTitles()).toEqual(['Spam', 'Wrong community', 'Harassment']);
      expect(within(card('Wrong community')).getByText(NEW_TEMPLATE)).toBeInTheDocument();
      expect(requests.variablesOf('RemovalReasons')).toHaveLength(1);
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Edit Wrong community' })).toHaveFocus(),
      );
      expect(await findToast('Reason saved')).toBeInTheDocument();
    });

    it('returns the focus to Edit after a cancel, and opens another reason with its own values', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();
      await openEdit(user, 'Spam');
      await fillIn(user, 'Something else', NEW_TEMPLATE);

      await user.click(screen.getByRole('button', { name: 'Close' }));
      await expectClosed();

      await waitFor(() => expect(screen.getByRole('button', { name: 'Edit Spam' })).toHaveFocus());
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);
      expect(requests.variablesOf('UpdateRemovalReason')).toEqual([]);
      await openEdit(user, 'Harassment');
      expect(titleBox()).toHaveValue('Harassment');
    });
  });

  describe('archive', () => {
    it('asks first, and Cancel returns the focus and sends nothing', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();

      const dialog = await openArchive(user, 'Off-topic');
      expect(dialog).toHaveAccessibleDescription(
        "Moderators can no longer pick this reason. Past removals keep it. You can't restore it.",
      );
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus(),
      );
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Archive Off-topic' })).toHaveFocus(),
      );
      expect(requests.variablesOf('ArchiveRemovalReason')).toEqual([]);
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);
    });

    it('takes the reason out of the list before the response, and focuses the next card', async () => {
      const requests = recordRequests();
      const { user } = await renderScreen();
      const { release } = hold('ArchiveRemovalReason');

      await confirmArchive(user, 'Off-topic');

      expect(cardTitles()).toEqual(['Spam', 'Harassment']);
      await waitFor(() => expect(cardHeading('Harassment')).toHaveFocus());
      expect(queryToast('Reason archived')).toBeUndefined();

      release();

      expect(await findToast('Reason archived')).toBeInTheDocument();
      expect(cardTitles()).toEqual(['Spam', 'Harassment']);
      expect(requests.variablesOf('ArchiveRemovalReason')).toEqual([{ id: 'reason-off-topic' }]);
      expect(requests.variablesOf('RemovalReasons')).toHaveLength(1);
    });

    it('focuses the previous card after the last one', async () => {
      const { user } = await renderScreen();

      await confirmArchive(user, 'Harassment');

      await waitFor(() => expect(cardHeading('Off-topic')).toHaveFocus());
      await findToast('Reason archived');
    });

    it('focuses the empty state after the only one', async () => {
      serveReasons(REMOVAL_REASONS.slice(0, 1));
      const { user } = await renderScreen();

      await confirmArchive(user, 'Spam');

      const heading = await screen.findByRole('heading', { level: 2, name: 'No removal reasons' });
      await waitFor(() => expect(heading).toHaveFocus());
      await findToast('Reason archived');
    });

    it('keeps the card and its place while the archived reasons show', async () => {
      const { user } = await renderScreen('/reasons?archived=1');

      await confirmArchive(user, 'Off-topic');

      await waitFor(() => expect(cardHeading('Off-topic')).toHaveFocus());
      expect(within(card('Off-topic')).getByText('Archived')).toBeInTheDocument();
      expect(
        within(card('Off-topic')).queryByRole('button', { name: 'Archive Off-topic' }),
      ).not.toBeInTheDocument();
      await findToast('Reason archived');
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment', 'Old rule']);
    });

    it('takes the reason out of the active list, which is not on screen', async () => {
      const { user, rerender } = await renderScreen();
      await user.click(archivedSwitch());
      rerender();
      await waitFor(() => expect(cardTitles()).toContain('Old rule'));
      await confirmArchive(user, 'Off-topic');
      await findToast('Reason archived');

      // The fixtures of the server do not follow the mutation: the list comes from the cache.
      await user.click(archivedSwitch());
      rerender();

      expect(cardTitles()).toEqual(['Spam', 'Harassment']);
    });

    it('archives before the active list was ever loaded', async () => {
      const { user } = await renderScreen('/reasons?archived=1');

      await confirmArchive(user, 'Spam');

      await findToast('Reason archived');
      expect(within(card('Spam')).getByText('Archived')).toBeInTheDocument();
    });

    it('brings the card back when the server fails, and Retry archives it', async () => {
      server.use(
        api.mutation('ArchiveRemovalReason', () => HttpResponse.json(serverError), { once: true }),
      );
      // After the handler above, so it runs first.
      const requests = recordRequests();
      const { user } = await renderScreen();

      await confirmArchive(user, 'Off-topic');

      const toast = await findToast("Couldn't archive the reason.");
      expect(toast).toHaveTextContent("It's back in the list.");
      expect(cardTitles()).toEqual(['Spam', 'Off-topic', 'Harassment']);

      const retry = within(toast).getByRole('button', { name: 'Retry' });
      // Radix lets the pointer into the toasts in a React transition.
      await waitFor(() => expect(retry).not.toHaveStyle({ pointerEvents: 'none' }));
      await user.click(retry);

      expect(await findToast('Reason archived')).toBeInTheDocument();
      expect(cardTitles()).toEqual(['Spam', 'Harassment']);
      expect(requests.variablesOf('ArchiveRemovalReason')).toEqual([
        { id: 'reason-off-topic' },
        { id: 'reason-off-topic' },
      ]);
    });

    it('offers no Retry for a reason that does not exist any more', async () => {
      server.use(api.mutation('ArchiveRemovalReason', () => HttpResponse.json(notFoundError)));
      const { user } = await renderScreen();

      await confirmArchive(user, 'Off-topic');

      const toast = await findToast("Couldn't archive the reason.");
      expect(toast).toHaveTextContent('This reason does not exist any more. Reload the page.');
      expect(within(toast).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    });
  });

  describe('axe', () => {
    async function expectNoViolations() {
      await act(async () => {
        expect(await axe(document.body)).toHaveNoViolations();
      });
    }

    it('has no violations in the list', async () => {
      await renderScreen('/reasons?archived=1');

      await expectNoViolations();
    });

    it('has no violations while the reasons load and in the empty state', async () => {
      serveReasons([]);
      const { release } = hold('RemovalReasons');
      renderWithProviders(<ReasonsScreen />, { route: '/reasons' });
      await expectNoViolations();

      release();
      await screen.findByRole('heading', { name: 'No removal reasons' });
      await expectNoViolations();
    });

    it('has no violations in the form, also with every error', async () => {
      server.use(api.mutation('UpdateRemovalReason', () => HttpResponse.json(serverError)));
      const { user } = await renderScreen();
      await openEdit(user, 'Spam');
      await submit(user, 'Save');
      await screen.findByText(SAVE_ERROR);
      await expectNoViolations();

      await fillIn(user, 'ab', 'Too short');
      await submit(user, 'Save');
      await screen.findByText(SHORT_TITLE);
      await expectNoViolations();
    });

    it('has no violations in the archive dialog', async () => {
      const { user } = await renderScreen();
      await openArchive(user, 'Spam');

      await expectNoViolations();
    });
  });
});
