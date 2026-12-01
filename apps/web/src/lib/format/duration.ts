const HOUR_MINUTES = 60;
const DAY_HOURS = 24;

/** Formats a number of minutes in its two largest units: "42 min", "3 h 10 min", "2 d 18 h". */
export function formatDuration(minutes: number) {
  const wholeMinutes = Math.round(minutes);
  if (wholeMinutes < HOUR_MINUTES) return `${wholeMinutes} min`;
  if (wholeMinutes < DAY_HOURS * HOUR_MINUTES) {
    return joinUnits(wholeMinutes, HOUR_MINUTES, 'h', 'min');
  }
  return joinUnits(Math.round(minutes / HOUR_MINUTES), DAY_HOURS, 'd', 'h');
}

function joinUnits(value: number, size: number, largeUnit: string, smallUnit: string) {
  const large = `${Math.floor(value / size)} ${largeUnit}`;
  const rest = value % size;
  return rest === 0 ? large : `${large} ${rest} ${smallUnit}`;
}
