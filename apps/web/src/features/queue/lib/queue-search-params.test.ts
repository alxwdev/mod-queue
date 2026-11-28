import { renderHook } from '@testing-library/react';
import { useQueueSearchParams } from '@/features/queue/hooks/use-queue-search-params';
import { toQueueVariables } from './queue-search-params';

// Jest runs no App Router, so `useSearchParams()` would return null: read the address instead.
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

function readQueueParams(url: string) {
  window.history.replaceState(null, '', url);
  const { result } = renderHook(() => useQueueSearchParams());
  return result.current[0];
}

describe('queue search params', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('gives no filters and the oldest items first for an empty URL', () => {
    expect(readQueueParams('/queue')).toEqual({
      reasons: [],
      types: [],
      communities: [],
      sort: 'OLDEST',
    });
  });

  it('reads every parameter', () => {
    const url =
      '/queue?reasons=SPAM,OFF_TOPIC&types=COMMENT&communities=indie-games,budget-travel' +
      '&age=LAST_HOUR&sort=MOST_REPORTED&item=6f1c1f4e-0c2a-4d7b-9a51-3b8e2d7c9f10';

    expect(readQueueParams(url)).toEqual({
      reasons: ['OFF_TOPIC', 'SPAM'],
      types: ['COMMENT'],
      communities: ['budget-travel', 'indie-games'],
      age: 'LAST_HOUR',
      sort: 'MOST_REPORTED',
      item: '6f1c1f4e-0c2a-4d7b-9a51-3b8e2d7c9f10',
    });
  });

  it('drops the values that the API does not know', () => {
    const url = '/queue?reasons=SPAM,HATE&types=VIDEO&age=TODAY&sort=RANDOM';

    expect(readQueueParams(url)).toEqual({
      reasons: ['SPAM'],
      types: [],
      communities: [],
      sort: 'OLDEST',
    });
  });
});

describe('toQueueVariables', () => {
  it('maps every filter and the sort, and leaves out the open item', () => {
    const variables = toQueueVariables({
      reasons: ['OFF_TOPIC', 'SPAM'],
      types: ['POST'],
      communities: ['budget-travel'],
      age: 'LAST_24_HOURS',
      sort: 'NEWEST',
      item: '6f1c1f4e-0c2a-4d7b-9a51-3b8e2d7c9f10',
    });

    expect(variables).toEqual({
      first: 50,
      filter: {
        reasons: ['OFF_TOPIC', 'SPAM'],
        types: ['POST'],
        communitySlugs: ['budget-travel'],
        age: 'LAST_24_HOURS',
      },
      sort: 'NEWEST',
    });
  });
});
