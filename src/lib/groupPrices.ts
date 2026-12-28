// A key group's prices as its form holds them: the multiplier, and own prices by model.
import type { ModelPrice } from "./api/modelPrices.ts";
import {
  covers,
  draftOfPrice,
  entryOfPrice,
  isEmptyPrice,
  priceFields,
  priceUnder,
  wrongPrices,
  type PriceDraft,
  type PriceEntry,
  type PriceField,
} from "./ownPrices.ts";

/** `row` tells the lines apart, whatever is removed before one: a stored one has its place. */
export type PriceLine = { row: number; match: string; price: PriceDraft };
/** `multiplier` null is an empty field, which is `NO_MULTIPLIER`. */
export type GroupPrices = { multiplier: number | null; lines: PriceLine[] };

export const NO_MULTIPLIER = 1;
export const MAX_MULTIPLIER = 1000;

let added = 0;
export const newPriceLine = (): PriceLine => ({ row: --added, match: "", price: draftOfPrice() });

type Stored = { multiplier?: number | null; models?: PriceEntry[] | null };

export function groupPricesOf(stored: unknown): GroupPrices {
  const { multiplier, models } = (stored ?? {}) as Stored;
  return {
    multiplier: multiplier ?? null,
    lines: (models ?? []).map((entry, row) => ({
      row,
      match: entry.match,
      price: draftOfPrice(entry),
    })),
  };
}

/** An untouched new line asks for nothing and is not stored. */
const isBlank = ({ match, price }: PriceLine) => !match.trim() && isEmptyPrice(price);

type LineErrors = { match?: true; price?: "required"; wrong: PriceField[] };
export type GroupPricesErrors = { multiplier?: true; lines: LineErrors[] };

/** What keeps the prices from being saved; undefined for nothing. */
export function groupPricesErrors({
  multiplier,
  lines,
}: GroupPrices): GroupPricesErrors | undefined {
  const isWrong = multiplier !== null && !(multiplier >= 0 && multiplier <= MAX_MULTIPLIER);
  const errors = lines.map((line): LineErrors => {
    if (isBlank(line)) return { wrong: [] };
    return {
      match: line.match.trim() ? undefined : true,
      price: isEmptyPrice(line.price) ? "required" : undefined,
      wrong: wrongPrices(line.price),
    };
  });
  const isClean = errors.every(({ match, price, wrong }) => !match && !price && !wrong.length);
  if (!isWrong && isClean) return undefined;
  return { multiplier: isWrong || undefined, lines: errors };
}

/**
 * What the empty fields of line `at` come to, for a model that the group serves: the price outside
 * the group times the multiplier, under the lines before it, which are not multiplied.
 */
export function priceUnderLine(
  { multiplier, lines }: GroupPrices,
  at: number,
  served: readonly ModelPrice[],
  own: readonly PriceEntry[],
) {
  const { match } = lines[at];
  const under = priceUnder(match, served, own, multiplier ?? NO_MULTIPLIER);
  if (!under) return undefined;
  for (const line of lines.slice(0, at).filter((each) => covers(each.match, match)))
    for (const field of priceFields) {
      const amount = line.price[field];
      if (amount !== null) under[field] = amount;
    }
  return under;
}

/** The group's `prices`; undefined where the form names none, so that the group has none. */
export function storedGroupPrices({ multiplier, lines }: GroupPrices) {
  const models = lines
    .filter((line) => !isBlank(line))
    .map(({ match, price }) => entryOfPrice(match, price));
  if (multiplier === null && !models.length) return undefined;
  return { ...(multiplier !== null && { multiplier }), ...(models.length > 0 && { models }) };
}
