// A duration as the server writes it, one or more number-unit pairs such as "1h" or "1h30m", and as
// a field shows it: one number of one unit.
const PAIR = /(\d+(?:\.\d+)?)(ns|us|µs|ms|s|m|h)/g;
const DURATION = new RegExp(`^(?:${PAIR.source})+$`);
const NANOSECONDS: Record<string, number> = {
  ns: 1,
  us: 1e3,
  µs: 1e3,
  ms: 1e6,
  s: 1e9,
  m: 60e9,
  h: 3600e9,
};

/** How long `text` is; null where it is no duration. */
export function nanoseconds(text: string): number | null {
  if (!DURATION.test(text)) return null;
  let total = 0;
  for (const [, n, unit] of text.matchAll(PAIR)) total += Number(n) * NANOSECONDS[unit];
  return total;
}

/** The units a field offers, the longest first. */
const letters = { hours: "h", minutes: "m", seconds: "s" } as const;
export type DurationUnit = keyof typeof letters;
export const durationUnits = Object.keys(letters) as DurationUnit[];
export type Duration = { count: number | null; unit: DurationUnit };

/**
 * `text` as one number of one unit; null where that would not be the same length, or where the sum is
 * too long to be exact. A single pair stays as it is written, and "1h30m" is 90 minutes.
 */
export function readDuration(text: string): Duration | null {
  if (!text) return { count: null, unit: "minutes" };
  const total = nanoseconds(text);
  if (total === null) return null;
  const single = durationUnits.find((unit) => text === `${parseFloat(text)}${letters[unit]}`);
  if (single) return { count: parseFloat(text), unit: single };
  if (!Number.isSafeInteger(total)) return null;
  const unit = durationUnits.find((each) => total % NANOSECONDS[letters[each]] === 0);
  return unit ? { count: total / NANOSECONDS[letters[unit]], unit } : null;
}

export const writeDuration = ({ count, unit }: Duration) =>
  count === null ? "" : `${count}${letters[unit]}`;
