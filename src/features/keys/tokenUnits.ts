// A key's token limit as its field shows it: a number of one unit, named alike in every language.
const sizes = { Token: 1, K: 1e3, M: 1e6, B: 1e9 } as const;
type TokenUnit = keyof typeof sizes;
export type TokenAmount = { count: number | null; unit: TokenUnit };
export const tokenUnits = Object.keys(sizes) as TokenUnit[];

/** `tokens` in the largest unit that holds one or more of it with at most three decimals. */
export function readTokens(tokens: number | null): TokenAmount {
  if (tokens === null) return { count: null, unit: "M" };
  const fits = (unit: TokenUnit) => tokens >= sizes[unit] && tokens % (sizes[unit] / 1000) === 0;
  const unit = (["B", "M", "K"] as const).find(fits) ?? "Token";
  return { count: tokens / sizes[unit], unit };
}

/** The tokens of what is typed; part of a token stays, for the server to refuse. */
export function writeTokens({ count, unit }: TokenAmount) {
  if (count === null || unit === "Token") return count;
  const tokens = count * sizes[unit];
  const whole = Math.round(tokens);
  // As binary numbers 1.005 * 1e6 is a little less than 1005000.
  return Math.abs(tokens - whole) <= whole * Number.EPSILON ? whole : tokens;
}
