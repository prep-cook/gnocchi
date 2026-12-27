const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });

const billions = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });

/**
 * A number made short, with three digits and the same letter in every language: "796M", "1.2B". The
 * largest letter is B, as in the units of a limit: "1,200B".
 */
export const compact = (n: number) =>
  n < 999.5e9 ? short.format(n) : `${billions.format(n / 1e9)}B`;
