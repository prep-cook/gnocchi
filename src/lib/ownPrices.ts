// The operator's own prices: the entries of `model-prices` and of a key group's `prices.models`, as
// the forms hold them and as they are written back.
import type { Config, ConfigChange } from "./api/config.ts";
import type { ModelPrice } from "./api/modelPrices.ts";
import { absent, readPath } from "./configPath.ts";
import { currentLocale } from "./i18n.ts";
import { wildcard } from "./modelNames.ts";

export const priceFields = ["input", "output", "cache-read", "cache-write"] as const;
export type PriceField = (typeof priceFields)[number];

/** US dollars per million tokens of the models that `match` names. An absent field keeps the list's. */
export type PriceEntry = { match: string } & Partial<Record<PriceField, number>>;

/** What the four fields hold: null is an empty one, which keeps the list's price, and 0 is free. */
export type PriceDraft = Record<PriceField, number | null>;

const OWN_PRICES = "model-prices";

export const ownPrices = (config: Config | undefined): readonly PriceEntry[] => {
  const stored = config && readPath(config, OWN_PRICES);
  return Array.isArray(stored) ? (stored as PriceEntry[]) : [];
};

export const draftOfPrice = (entry?: PriceEntry): PriceDraft => ({
  input: entry?.input ?? null,
  output: entry?.output ?? null,
  "cache-read": entry?.["cache-read"] ?? null,
  "cache-write": entry?.["cache-write"] ?? null,
});

export const isEmptyPrice = (draft: PriceDraft) =>
  priceFields.every((field) => draft[field] === null);

/** The fields whose number is no price. */
export const wrongPrices = (draft: PriceDraft) =>
  priceFields.filter((field) => draft[field] !== null && !(draft[field] >= 0));

/** The entry of a filled form; an empty field is left out of it. */
export const entryOfPrice = (match: string, draft: PriceDraft): PriceEntry => ({
  match: match.trim(),
  ...Object.fromEntries(
    priceFields.flatMap((field) => (draft[field] === null ? [] : [[field, draft[field]]])),
  ),
});

const same = (name: string) => name.trim().toLowerCase();
const isPattern = (match: string) => match.includes("*");

/** Whether `match` names `model`, compared as the server does. */
export const covers = (match: string, model: string) => wildcard(same(match), same(model));

export const entryFor = (entries: readonly PriceEntry[], match: string) =>
  entries.find((entry) => same(entry.match) === same(match));

export const withoutPrice = (entries: readonly PriceEntry[], match: string) =>
  entries.filter((entry) => same(entry.match) !== same(match));

const isSamePrice = (a: PriceEntry, b: PriceEntry) =>
  priceFields.every((field) => (a[field] ?? null) === (b[field] ?? null));

/**
 * `entries` with `entry` in it. The last entry that names a model wins, so one for a single model
 * goes to the end, and a new pattern before the single models that follow the other patterns. One
 * whose rates are as stored keeps its place: moved, it would win over the entries after it. `from`
 * is the entry the form was opened on: a pattern that covers it takes its place.
 */
export function withPrice(entries: readonly PriceEntry[], entry: PriceEntry, from?: string) {
  const isWidened = from !== undefined && isPattern(entry.match) && covers(entry.match, from);
  const kept =
    isWidened && same(from) !== same(entry.match) ? withoutPrice(entries, from) : entries;
  const old = entryFor(kept, entry.match);
  if (old && isSamePrice(old, entry)) return kept;
  if (!isPattern(entry.match)) return [...withoutPrice(kept, entry.match), entry];
  if (old) return kept.map((each) => (each === old ? entry : each));
  const patterns = kept.map((old) => isPattern(old.match));
  const at = patterns.lastIndexOf(true) + 1;
  return [...kept.slice(0, at), entry, ...kept.slice(at)];
}

/** The write of `next` over `shown`, the entries that the form was opened on. */
export const priceChange = (
  shown: readonly PriceEntry[],
  next: readonly PriceEntry[],
): ConfigChange => ({
  path: OWN_PRICES,
  before: shown.length ? shown : absent,
  next: next.length ? next : absent,
  unset: absent,
});

const answered = {
  input: "input",
  output: "output",
  "cache-read": "cache_read",
  "cache-write": "cache_write",
} as const satisfies Record<PriceField, string>;

/** The server keeps nine decimals; a product of two floats can have more. */
const rounded = (value: number) => Number(value.toFixed(9));

const isCache = (field: PriceField) => field.startsWith("cache");

/**
 * What the empty fields of an entry for `match` come to: the list's price under the entries that
 * apply before it, times the multiplier. A field that nothing names is left out. Undefined where
 * `match` is not one served model, such as a pattern, whose models have a price each.
 */
export function priceUnder(
  match: string,
  prices: readonly ModelPrice[],
  before: readonly PriceEntry[],
  multiplier = 1,
): Partial<Record<PriceField, number>> | undefined {
  const served = prices.find(({ model }) => same(model) === same(match));
  if (!served) return undefined;
  const own = before.filter((entry) => covers(entry.match, match));
  return Object.fromEntries(
    priceFields.flatMap((field) => {
      const named = [served.default?.[answered[field]], ...own.map((entry) => entry[field])];
      const value = named.filter((each) => each !== undefined && each !== null).at(-1);
      return value === undefined ? [] : [[field, rounded(Number(value) * multiplier)]];
    }),
  );
}

/** What an empty field comes to: a cache rate that nothing names is the input's, typed or not. */
export const emptyField = (
  field: PriceField,
  under: Partial<Record<PriceField, number>>,
  input: number | null,
) => under[field] ?? (isCache(field) ? (input ?? under.input) : undefined);

/** What the server's prices are in. */
export const CURRENCY = "USD";

/** A price as it is written: whole dollars bare, else cents and every further decimal it has. */
export function dollars(amount: number | string) {
  const isWhole = Number.isInteger(Number(amount));
  return new Intl.NumberFormat(currentLocale(), {
    style: "currency",
    currency: CURRENCY,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 9,
  }).format(Number(amount));
}
