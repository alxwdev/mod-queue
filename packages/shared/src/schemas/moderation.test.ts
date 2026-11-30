import { MAX_BULK_IDS } from '../constants';
import {
  approveInputSchema,
  banDurationDaysSchema,
  type BanFormValues,
  banInputSchema,
  contentIdsSchema,
  messageSchema,
  moderationFormSchema,
  type RemoveFormValues,
  removeInputSchema,
  toBanInput,
  toRemoveInput,
} from './moderation';

function uuids(count: number): string[] {
  return Array.from(
    { length: count },
    (_, n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  );
}

const [ID] = uuids(1) as [string];
const REASON_ID = '11111111-1111-4111-8111-111111111111';

describe('contentIdsSchema', () => {
  it.each([1, MAX_BULK_IDS])('accepts %i unique ids', (count) => {
    expect(contentIdsSchema.safeParse(uuids(count)).success).toBe(true);
  });

  it.each([0, MAX_BULK_IDS + 1])('rejects %i ids', (count) => {
    expect(contentIdsSchema.safeParse(uuids(count)).success).toBe(false);
  });

  it('rejects duplicate ids', () => {
    expect(contentIdsSchema.safeParse([ID, ID]).success).toBe(false);
  });

  it('rejects an id that is not a UUID, at its index', () => {
    const result = contentIdsSchema.safeParse([ID, 'abc']);

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[1]]);
  });
});

describe('messageSchema', () => {
  it('trims the message', () => {
    expect(messageSchema.parse('  Hi  ')).toBe('Hi');
  });

  it('accepts 1000 characters after trimming', () => {
    expect(messageSchema.safeParse(` ${'a'.repeat(1000)} `).success).toBe(true);
  });

  it('rejects a message over 1000 characters', () => {
    expect(messageSchema.safeParse('a'.repeat(1001)).success).toBe(false);
  });
});

describe('banDurationDaysSchema', () => {
  it.each([1, 3, 7, 30, null])('accepts %p', (days) => {
    expect(banDurationDaysSchema.safeParse(days).success).toBe(true);
  });

  it.each([0, 2, 365, undefined, '7'])('rejects %p', (days) => {
    expect(banDurationDaysSchema.safeParse(days).success).toBe(false);
  });
});

describe('input schemas', () => {
  it('approveInputSchema reports bad ids at contentIds', () => {
    const result = approveInputSchema.safeParse({ contentIds: [] });

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['contentIds']]);
  });

  it('removeInputSchema returns a trimmed message', () => {
    const input = { contentIds: [ID], removalReasonId: REASON_ID, messageToUser: ' Hi ' };

    expect(removeInputSchema.parse(input)).toEqual({ ...input, messageToUser: 'Hi' });
  });

  it.each([undefined, null, '', '   '])(
    'removeInputSchema returns a null message for %p',
    (message) => {
      const input = { contentIds: [ID], removalReasonId: REASON_ID, messageToUser: message };

      expect(removeInputSchema.parse(input).messageToUser).toBeNull();
    },
  );

  it('removeInputSchema rejects a removal reason id that is not a UUID', () => {
    const result = removeInputSchema.safeParse({ contentIds: [ID], removalReasonId: 'abc' });

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['removalReasonId']]);
  });

  it('banInputSchema requires durationDays; null is a permanent ban', () => {
    const input = { contentIds: [ID], removalReasonId: REASON_ID };

    expect(banInputSchema.safeParse(input).success).toBe(false);
    expect(banInputSchema.parse({ ...input, durationDays: null }).durationDays).toBeNull();
    expect(banInputSchema.parse({ ...input, durationDays: 7 }).durationDays).toBe(7);
  });
});

const MESSAGE = 'Hi {{username}}, please read the rules.';

const REMOVE: RemoveFormValues = {
  action: 'remove',
  removalReasonId: REASON_ID,
  notifyUser: true,
  messageToUser: MESSAGE,
};

const BAN: BanFormValues = { ...REMOVE, action: 'ban', duration: '7' };

/** The issues of the form values as [field, message] pairs. */
function formIssues(values: unknown) {
  const { error } = moderationFormSchema.safeParse(values);
  return error?.issues.map((issue) => [issue.path.join('.'), issue.message]) ?? [];
}

describe.each([
  ['remove', REMOVE],
  ['ban', BAN],
])('moderationFormSchema, %s', (_action, values) => {
  it('accepts valid values and trims the message', () => {
    expect(moderationFormSchema.parse({ ...values, messageToUser: ` ${MESSAGE} ` })).toEqual(
      values,
    );
  });

  it('requires a reason', () => {
    expect(formIssues({ ...values, removalReasonId: '' })).toEqual([
      ['removalReasonId', 'Choose a reason'],
    ]);
  });

  it.each([
    ['a missing message', undefined],
    ['an empty message', ''],
    ['a message of 9 characters', 'a'.repeat(9)],
    ['a message of 9 characters and spaces', `  ${'a'.repeat(9)}  `],
  ])('rejects %s when the user is notified', (_name, messageToUser) => {
    expect(formIssues({ ...values, messageToUser })).toEqual([
      ['messageToUser', 'Enter a message of at least 10 characters.'],
    ]);
  });

  it('rejects a message of 1001 characters when the user is notified', () => {
    expect(formIssues({ ...values, messageToUser: 'a'.repeat(1001) })).toEqual([
      ['messageToUser', 'Shorten the message to 1000 characters or fewer.'],
    ]);
  });

  it.each([10, 1000])('accepts a message of %i characters', (length) => {
    expect(formIssues({ ...values, messageToUser: 'a'.repeat(length) })).toEqual([]);
  });

  it('names an unknown placeholder', () => {
    expect(formIssues({ ...values, messageToUser: 'Hi {{foo}}, please read the rules.' })).toEqual([
      ['messageToUser', 'Unknown placeholder {{foo}}'],
    ]);
  });

  it('names several unknown placeholders in one message', () => {
    expect(formIssues({ ...values, messageToUser: '{{foo}} {{ username }} {{foo}}' })).toEqual([
      ['messageToUser', 'Unknown placeholders {{foo}}, {{ username }}'],
    ]);
  });

  // The message field is hidden then: an error there would block the form without a visible cause.
  it.each([
    ['no message', undefined],
    ['a message of 9 characters', 'a'.repeat(9)],
    ['a message of 1001 characters', 'a'.repeat(1001)],
    ['an unknown placeholder', 'Hi {{foo}}, please read the rules.'],
  ])('accepts %s when the user is not notified', (_name, messageToUser) => {
    expect(formIssues({ ...values, notifyUser: false, messageToUser })).toEqual([]);
  });

  it('reports the reason and the message together', () => {
    const fields = formIssues({ ...values, removalReasonId: '', messageToUser: '' }).map(
      ([field]) => field,
    );

    expect(fields).toEqual(['removalReasonId', 'messageToUser']);
  });
});

describe('moderationFormSchema', () => {
  it('rejects an unknown action', () => {
    expect(formIssues({ ...REMOVE, action: 'approve' }).map(([field]) => field)).toEqual([
      'action',
    ]);
  });

  it('rejects an unknown ban duration', () => {
    expect(formIssues({ ...BAN, duration: '2' }).map(([field]) => field)).toEqual(['duration']);
  });

  it.each([undefined, false])('rejects a permanent ban with confirmPermanent %p', (confirmed) => {
    expect(formIssues({ ...BAN, duration: 'permanent', confirmPermanent: confirmed })).toEqual([
      ['confirmPermanent', 'Confirm that the ban is permanent.'],
    ]);
  });

  it('accepts a confirmed permanent ban', () => {
    expect(formIssues({ ...BAN, duration: 'permanent', confirmPermanent: true })).toEqual([]);
  });

  it.each(['1', '3', '7', '30'])('needs no confirmation for a ban of %s days', (duration) => {
    expect(formIssues({ ...BAN, duration, confirmPermanent: false })).toEqual([]);
  });
});

describe('toRemoveInput', () => {
  it('maps the values to the API input', () => {
    expect(toRemoveInput([ID], REMOVE)).toEqual({
      contentIds: [ID],
      removalReasonId: REASON_ID,
      messageToUser: MESSAGE,
    });
  });

  it('sends no message when the user is not notified', () => {
    expect(toRemoveInput([ID], { ...REMOVE, notifyUser: false }).messageToUser).toBeNull();
  });

  it.each([true, false])('gives input that the API accepts as it is (notify: %p)', (notifyUser) => {
    const input = toRemoveInput([ID], { ...REMOVE, notifyUser });

    expect(removeInputSchema.parse(input)).toEqual(input);
  });
});

describe('toBanInput', () => {
  it('maps the values to the API input', () => {
    expect(toBanInput([ID], BAN)).toEqual({
      contentIds: [ID],
      removalReasonId: REASON_ID,
      messageToUser: MESSAGE,
      durationDays: 7,
    });
  });

  it.each([
    ['1', 1],
    ['3', 3],
    ['7', 7],
    ['30', 30],
    ['permanent', null],
  ] as const)('maps the duration %p to %p', (duration, durationDays) => {
    const input = toBanInput([ID], { ...BAN, duration });

    expect(input.durationDays).toBe(durationDays);
    // The input passes the schema of the API as it is.
    expect(banInputSchema.parse(input)).toEqual(input);
  });

  it('sends no message when the user is not notified', () => {
    expect(toBanInput([ID], { ...BAN, notifyUser: false }).messageToUser).toBeNull();
  });
});
