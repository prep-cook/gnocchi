// A key group's prices as its form holds them: the multiplier, and own prices by model.
import type { ModelPrice } from "./api/modelPrices.ts";
import { equal } from "./compare.ts";
import {
  covers,
  draftOfPrice,
  entryOfPrice,
  isEmptyPrice,
  priceFields,
  priceUnder,
  same,
  wrongPrices,
  type PriceDraft,
  type PriceEntry,
  type PriceField,
} from "./ownPrices.ts";

/**
 * `row` tells the lines apart, whatever is removed before one: a stored one has its place, and a
 * new one a number below 0.
 */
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

const lineOf = (lines: readonly PriceLine[], { match }: PriceLine) =>
  lines.find((line) => same(line.match) === same(match));

/**
 * `draft`, which was made from `was`, once the server holds `now` instead: the multiplier by itself
 * and each line by its match. What was typed stays, also where `now` has another price for the same
 * match, and the rest is `now`'s. A removed line comes back if its price changed meanwhile. The last
 * line that names a model wins, so a line that `now` does not have keeps its place: a renamed one
 * that of the line it was, another stored one after the line before it.
 */
export function rebaseGroupPrices(
  was: GroupPrices,
  now: GroupPrices,
  draft: GroupPrices,
): GroupPrices {
  const isAsBefore = (line: PriceLine) => equal(line.price, lineOf(was.lines, line)?.price);
  /** What `line` is called in the draft, where that is a name `now` does not have. */
  const renamed = (line: PriceLine) => {
    if (lineOf(draft.lines, line)) return undefined;
    const row = lineOf(was.lines, line)?.row;
    const own = draft.lines.find((each) => each.row === row);
    return own && !lineOf(now.lines, own) ? own : undefined;
  };
  const inPlace = new Set(now.lines.map(renamed));
  const lines = now.lines.flatMap((line) => {
    const typed = lineOf(draft.lines, line);
    if (typed) return [isAsBefore(typed) ? line : { ...line, price: typed.price }];
    const own = renamed(line);
    // In the place of the line it was, a renamed one takes its row, and so is known again in the
    // next rebase.
    if (isAsBefore(line)) return own ? [{ ...own, row: line.row }] : [];
    return own ? [{ ...own, row: newPriceLine().row }, line] : [line];
  });
  for (const [at, line] of draft.lines.entries()) {
    if (lineOf(now.lines, line) || inPlace.has(line) || isAsBefore(line)) continue;
    const placeOf = (each: PriceLine) => lines.findIndex((l) => same(l.match) === same(each.match));
    const isPlaced = (place: number) => place >= 0;
    const before = draft.lines.slice(0, at).map(placeOf).filter(isPlaced).at(-1) ?? -1;
    const next =
      draft.lines
        .slice(at + 1)
        .map(placeOf)
        .find(isPlaced) ?? lines.length;
    lines.splice(line.row < 0 ? next : before + 1, 0, { ...line, row: newPriceLine().row });
  }
  const { multiplier } = draft.multiplier === was.multiplier ? now : draft;
  return { multiplier, lines };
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
