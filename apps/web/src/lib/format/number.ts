// A fixed locale: the UI is in English, and the server and the browser give the same text.
const numberFormat = new Intl.NumberFormat('en-US');

/** Formats a whole number with thousands separators: 10512 gives "10,512". */
export function formatNumber(value: number) {
  return numberFormat.format(value);
}

/** A count with its noun, which takes an "s" unless the count is 1: "1 report", "10,512 reports". */
export function formatCount(count: number, noun: string) {
  return `${formatNumber(count)} ${count === 1 ? noun : `${noun}s`}`;
}
