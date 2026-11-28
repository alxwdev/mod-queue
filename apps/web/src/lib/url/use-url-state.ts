import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { z } from 'zod';

type UrlValue = string | readonly string[] | undefined;
type UrlSchema = z.ZodObject<Record<string, z.ZodType<UrlValue>>>;
type SetUrlState<State> = (patch: Partial<State>, options: { history: 'replace' | 'push' }) => void;

function normalizeList(items: readonly string[]): string[] {
  return [...new Set(items)].filter((item) => item !== '').sort();
}

function readField(field: z.ZodType<UrlValue>, raw: string | null, fallback: UrlValue): UrlValue {
  let value: UrlValue = raw ?? '';
  if (field instanceof z.ZodArray) {
    // Each item is checked on its own, so a link with one outdated value keeps the valid ones.
    value = normalizeList(value.split(',')).filter(
      (item) => z.safeParse(field.element, item).success,
    );
  }
  // A missing or empty value, and a list without a valid item, give the default.
  if (value.length === 0) return fallback;
  const result = field.safeParse(value);
  return result.success ? result.data : fallback;
}

function writeField(value: UrlValue): string {
  if (value === undefined) return '';
  return typeof value === 'string' ? value : normalizeList(value).join(',');
}

function parseState<Schema extends UrlSchema>(
  schema: Schema,
  defaults: z.output<Schema>,
  params: URLSearchParams,
): z.output<Schema> {
  const fallbacks: Record<string, UrlValue> = defaults;
  const state: Record<string, UrlValue> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    state[key] = readField(field, params.get(key), fallbacks[key]);
  }
  return state as z.output<Schema>;
}

/**
 * Keeps view state in the URL search params. Lists are `z.array()` fields, written as sorted
 * comma-separated values; invalid values give the defaults, and default values stay out of the URL.
 */
export function useUrlState<Schema extends UrlSchema>(
  schema: Schema,
  { defaults }: { defaults: z.output<Schema> },
): [z.output<Schema>, SetUrlState<z.output<Schema>>] {
  const searchParams = useSearchParams();
  const state = useMemo(
    () => parseState(schema, defaults, searchParams),
    [schema, defaults, searchParams],
  );

  const setState = useCallback<SetUrlState<z.output<Schema>>>(
    (patch, { history }) => {
      // The current address, not the rendered one: a second call in the same event keeps the first.
      const params = new URLSearchParams(window.location.search);
      const next: Record<string, UrlValue> = { ...parseState(schema, defaults, params), ...patch };
      const fallbacks: Record<string, UrlValue> = defaults;
      for (const key of Object.keys(schema.shape)) {
        const value = writeField(next[key]);
        if (value === '' || value === writeField(fallbacks[key])) params.delete(key);
        else params.set(key, value);
      }

      const url = new URL(window.location.href);
      // Commas stay readable: `reasons=OFF_TOPIC,SPAM`, not `OFF_TOPIC%2CSPAM`.
      url.search = params.toString().replaceAll('%2C', ',');
      if (url.href === window.location.href) return;
      // Next.js patches both methods: useSearchParams() follows them without a server request.
      if (history === 'push') window.history.pushState(null, '', url.href);
      else window.history.replaceState(null, '', url.href);
    },
    [schema, defaults],
  );

  return [state, setState];
}
