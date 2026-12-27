// What the cost view says of the server's sums. The amounts are its decimal strings, never added up.
import type { CostDay } from "../../components/charts/index.ts";
import type { DaySpan, UsageCost, UsageCosts } from "../../lib/api/observability.ts";
import { nameOfId } from "../../lib/clientKeys.ts";
import { compact } from "../../lib/compact.ts";
import { label } from "../../lib/credentials.ts";
import { currentLocale, t } from "../../lib/i18n.ts";

/** The days the view can cover; the server's own span is the default. */
export const ranges = [7, 30, 90] as const;
export const DEFAULT_RANGE = 30;
export const rangeOf = (value: string | undefined) =>
  ranges.find((days) => String(days) === value) ?? DEFAULT_RANGE;

/** What a row of the table stands for, as the server names it. */
export const groups = ["provider", "client_key", "model"] as const;
export type Group = (typeof groups)[number];
export const groupOf = (value: string | undefined): Group =>
  groups.find((group) => group === value) ?? "provider";

export const groupWords: Record<Group, () => string> = {
  provider: () => t("usage.sources.source"),
  client_key: () => t("usage.cost.key"),
  model: () => t("usage.cost.model"),
};

const DAY = 86_400_000;
/** Days are counted in UTC, where each has 24 hours. */
const addDays = (day: string, n: number) =>
  new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** The `days` days that end with `to`. */
export const spanTo = (to: string, days: number): DaySpan => ({ from: addDays(to, 1 - days), to });

/** A day written out: "Dec 27, 2026". */
export const dateWords = (day: string) =>
  new Intl.DateTimeFormat(currentLocale(), { dateStyle: "medium", timeZone: "UTC" }).format(
    Date.parse(day),
  );

export const tokensOf = (sum: UsageCost) => sum.input_tokens + sum.output_tokens;

/** Whether none of its tokens has a known price, so that its amount of 0 is no price. */
export const isUnpriced = (sum: UsageCost) =>
  sum.unpriced_tokens > 0 && sum.unpriced_tokens >= tokensOf(sum);
export const isPartlyPriced = (sum: UsageCost) => sum.unpriced_tokens > 0 && !isUnpriced(sum);

/** Dollars and cents of a decimal string; an amount below one cent says so. */
export function usd(amount: string) {
  const money = new Intl.NumberFormat(currentLocale(), {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
  });
  if (Number(amount) > 0 && Number(amount) < 0.01) return `< ${money.format(0.01)}`;
  // Given the string, it rounds the decimal itself; TypeScript's ES2022 types know only numbers.
  return money.format(amount as unknown as number);
}

export const costWords = (sum: UsageCost) =>
  isUnpriced(sum) ? t("usage.cost.noPrice") : usd(sum.cost_usd);

/** The share of the input that came from a cache; null without input. */
export const cachedShare = (sum: UsageCost) =>
  sum.input_tokens ? sum.cached_input_tokens / sum.input_tokens : null;

const nothing: UsageCost = {
  requests: 0,
  input_tokens: 0,
  cached_input_tokens: 0,
  cache_write_tokens: 0,
  output_tokens: 0,
  cost_usd: "0",
  unpriced_tokens: 0,
};

/** The chart's bars, one for every day of the span: the server leaves out those without usage. */
export function daysOf({ from, to, rows }: UsageCosts): CostDay[] {
  const used = new Map(rows.map((row) => [row.value, row]));
  const tick = new Intl.DateTimeFormat(currentLocale(), {
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  });
  const days: CostDay[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const sum = used.get(day) ?? nothing;
    days.push({
      tick: tick.format(Date.parse(day)),
      date: dateWords(day),
      amount: Number(sum.cost_usd),
      cost: costWords(sum),
      tokens: compact(tokensOf(sum)),
    });
  }
  return days;
}

/** The provider whose mark a model carries, by how its maker names models. */
const makers: [name: RegExp, provider: string][] = [
  [/^claude/, "claude"],
  [/^(gpt|chatgpt|codex|o\d)/, "openai"],
  [/^gemini/, "gemini"],
  [/^grok/, "xai"],
  [/^kimi/, "kimi"],
  [/^qwen/, "qwen"],
  [/^devin/, "devin"],
];
export const makerOf = (model: string) =>
  makers.find(([name]) => name.test(model.toLowerCase()))?.[1] ?? "";

type Keys = Parameters<typeof nameOfId>[0];

/** The first part of a resource id, enough to tell two keys apart. */
const shortId = (id: string) => id.slice(0, 8);

/** `keys` undefined: they could not be read, so a key missing from them is not called deleted. */
function keyWords(id: string, keys: Keys | undefined) {
  if (!id) return t("usage.cost.noKey");
  if (!keys) return shortId(id);
  return nameOfId(keys, id) ?? t("usage.cost.deletedKey", { id: shortId(id) });
}

/** What a row is called. */
export function nameOf(group: Group, value: string, keys: Keys | undefined) {
  if (group === "client_key") return keyWords(value, keys);
  if (group === "provider") return label(value);
  // The server's name for the models past the 500 it counts in a day.
  return value === "other" ? t("usage.cost.otherModels") : value;
}
