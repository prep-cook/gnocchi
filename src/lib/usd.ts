// Amounts of US dollars: how they are written, and how far one has used up another.
import { currentLocale } from "./i18n.ts";
import { percentUsed } from "./keyWords.ts";

/** What the server's prices and costs are in. */
export const CURRENCY = "USD";

const format = (digits: Intl.NumberFormatOptions = {}) =>
  new Intl.NumberFormat(currentLocale(), {
    style: "currency",
    currency: CURRENCY,
    currencyDisplay: "narrowSymbol",
    ...digits,
  });

/** Dollars and cents of a decimal string; an amount below one cent says so. */
export function usd(amount: string) {
  if (Number(amount) > 0 && Number(amount) < 0.01) return `< ${format().format(0.01)}`;
  // Given the string, it rounds the decimal itself; TypeScript's ES2022 types know only numbers.
  return format().format(amount as unknown as number);
}

/** A price or a limit as it was set: whole dollars bare, else cents and every further decimal. */
export const dollars = (amount: number | string) =>
  format({
    minimumFractionDigits: Number.isInteger(Number(amount)) ? 0 : 2,
    maximumFractionDigits: 9,
  }).format(Number(amount));

/** Whole billionths of a dollar, which the server counts in: 0.29 of 1 is 29 %, not 28.99. */
const nanos = (amount: number | string) => Math.round(Number(amount) * 1e9);

export const usdPercent = (used: string, limit: number | string) =>
  percentUsed(nanos(used), nanos(limit));

/** What is left of `limit`, for `usd` to write; nothing once it is passed. */
export const usdLeft = (used: string, limit: string) =>
  String(Math.max(0, nanos(limit) - nanos(used)) / 1e9);
