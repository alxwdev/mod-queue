import { useEffect, useState } from 'react';

/** Gives `value` after it has stayed the same for `delayMs`; the first value comes at once. */
export function useDebouncedValue<Value>(value: Value, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
