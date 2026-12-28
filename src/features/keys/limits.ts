// A key's limits as the form holds them and as they are written, and what the table says of them.
import type { ClientKey, ClientKeySpec } from "../../lib/api/clientKeys.ts";
import type { ClientKeyUsage, Counted, KeyLimit, Reset } from "../../lib/api/keyLimit.ts";
import { compact } from "../../lib/compact.ts";
import { equal } from "../../lib/compare.ts";
import { list, t } from "../../lib/i18n.ts";
import { dayOf, percentUsed, written } from "../../lib/keyWords.ts";
import { dollars, usd, usdPercent } from "../../lib/usd.ts";
import { readTokens, writeTokens, type TokenAmount } from "./tokenUnits.ts";

export const resets: Reset[] = ["never", "day", "week", "month"];
/** When a key expires, as the form offers it: never, in so many days, or on a date. */
export const spans = ["never", "7", "30", "90", "date"] as const;

export type LimitDraft = {
  /** Which of the two numbers is the limit; the other is only kept while the form is open. */
  counted: Counted;
  /** As typed, with its unit. No count is no limit, as is no amount of dollars. */
  tokens: TokenAmount;
  usd: number | null;
  reset: Reset;
  span: (typeof spans)[number];
  /** The day of `span: "date"`, such as "2027-01-07". */
  date: string;
  /** No name is every model. */
  models: string[];
  /** No value is no limit, of requests at once as of those in a minute. */
  concurrent: number | null;
  perMinute: number | null;
  /** The fields that show text which is no number, where the draft still has the value before. */
  unread: Field[];
};

/** The instant a key that expires on `day` stops: that day's last second, here. */
function endOfDay(day: string) {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date, 23, 59, 59).toISOString().replace(".000Z", "Z");
}

function daysAhead(days: number, now: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  return dayOf(date.getTime());
}

const countedBy = (limit: KeyLimit | undefined): Counted =>
  limit?.usd === undefined ? "tokens" : "usd";

export const draftOf = (spec: Partial<ClientKeySpec> = {}): LimitDraft => ({
  counted: countedBy(spec.limit),
  tokens: readTokens(spec.limit?.tokens ?? null),
  usd: spec.limit?.usd ?? null,
  reset: spec.limit?.reset ?? "never",
  span: spec["expires-at"] ? "date" : "never",
  date: spec["expires-at"] ? dayOf(spec["expires-at"]) : "",
  models: spec.models ?? [],
  concurrent: spec["max-concurrent-requests"] ?? null,
  perMinute: spec["requests-per-minute"] ?? null,
  unread: [],
});

function expiryOf({ span, date }: LimitDraft, was: string | undefined, now: number) {
  if (span === "never") return undefined;
  if (span !== "date") return endOfDay(daysAhead(Number(span), now));
  // A day left as it was keeps the stored instant, which need not be the day's end.
  return was && dayOf(was) === date ? was : endOfDay(date);
}

/** The number that is the limit; null for none. */
export const limitIn = ({ counted, tokens, usd }: LimitDraft) =>
  counted === "usd" ? usd : writeTokens(tokens);

/** The stored limit with the draft's in its place, of which the server takes one kind. */
function limitOf(draft: LimitDraft, stored: KeyLimit | undefined): KeyLimit | undefined {
  const amount = limitIn(draft);
  if (amount === null) return undefined;
  const kept = { ...stored } as { tokens?: undefined; usd?: undefined };
  delete kept.tokens;
  delete kept.usd;
  const { reset } = draft;
  return draft.counted === "usd"
    ? { ...kept, usd: amount, reset }
    : { ...kept, tokens: amount, reset };
}

/** `spec` with what the draft limits; what the form does not hold is kept. */
export function specOf(spec: ClientKeySpec, draft: LimitDraft, now = Date.now()): ClientKeySpec {
  const next = { ...spec };
  delete next["expires-at"];
  delete next.limit;
  delete next.models;
  delete next["max-concurrent-requests"];
  delete next["requests-per-minute"];
  if (draft.models.length) next.models = draft.models;
  if (draft.concurrent !== null) next["max-concurrent-requests"] = draft.concurrent;
  if (draft.perMinute !== null) next["requests-per-minute"] = draft.perMinute;
  const expires = expiryOf(draft, spec["expires-at"], now);
  if (expires) next["expires-at"] = expires;
  const limit = limitOf(draft, spec.limit);
  if (limit) next.limit = limit;
  return next;
}

/** `spec` switched on or off. */
export function switched(spec: ClientKeySpec, on: boolean): ClientKeySpec {
  const next: ClientKeySpec = { ...spec, disabled: true };
  if (on) delete next.disabled;
  return next;
}

/**
 * Whether the reports say what the page's copy of the config does not, as after another client's
 * write: other keys, another limit, or a state that a key's switch and expiry do not explain.
 */
export function isBehind(
  keys: readonly ClientKey[],
  reports: readonly ClientKeyUsage[],
  at: number,
) {
  const specs = new Map(keys.map((key) => [key.id, key.spec]));
  if (reports.length !== keys.length) return true;
  return reports.some(({ id, tokens, cost_usd: cost, state }) => {
    const spec = specs.get(id);
    if (!spec) return true;
    if (tokens?.limit !== spec.limit?.tokens) return true;
    if ((cost ? Number(cost.limit) : undefined) !== spec.limit?.usd) return true;
    const isOff = !!spec.disabled;
    const isPast = !!spec["expires-at"] && Date.parse(spec["expires-at"]) <= at;
    if (state === "disabled") return !isOff;
    if (state === "expired") return !isPast;
    return isOff || isPast;
  });
}

/** What is used of the limit, in words ("—" where it is unread) and in percent (then null). */
export function usedOf({ limit }: ClientKeySpec, usage: ClientKeyUsage | undefined) {
  if (!limit) return { words: t("keys.limit.none"), percent: null };
  if (limit.usd !== undefined) {
    const used = usage?.cost_usd?.used;
    const words = { used: used === undefined ? "—" : usd(used), limit: dollars(limit.usd) };
    return {
      words: t("keys.limit.spent", words),
      percent: used === undefined ? null : usdPercent(used, limit.usd),
    };
  }
  const used = usage?.tokens?.used;
  const words = { used: used === undefined ? "—" : compact(used), limit: compact(limit.tokens) };
  return {
    words: t("keys.limit.used", words),
    percent: used === undefined ? null : percentUsed(used, limit.tokens),
  };
}

/** When the count starts anew; nothing for a count that never does. */
export const resetWords = (resetsAt: string | null | undefined) =>
  resetsAt ? t("keys.reset.on", { date: written(resetsAt) }) : undefined;

/**
 * What the form says of the stored count: when it starts anew (`nextReset`), or that saving does
 * that, as another kind of limit or another period does. Nothing where no count is or will be.
 */
export function countWords(
  stored: KeyLimit | undefined,
  draft: LimitDraft,
  nextReset: string | undefined,
) {
  if (!stored || limitIn(draft) === null) return undefined;
  const isKept = countedBy(stored) === draft.counted && stored.reset === draft.reset;
  return isKept ? nextReset : t("keys.reset.anew");
}

/**
 * The lines of the limit cell's tooltip: amounts from a thousand dollars, which the cell can cut,
 * when the count starts anew, and what limits requests.
 */
export function detailWords(spec: ClientKeySpec, usage: ClientKeyUsage | undefined) {
  const { models } = spec;
  const concurrent = spec["max-concurrent-requests"];
  const perMinute = spec["requests-per-minute"];
  return [
    (spec.limit?.usd ?? 0) >= 1000 && usedOf(spec, usage).words,
    resetWords(usage?.resets_at),
    models && t("keys.limit.models", { models: list(models) }),
    concurrent && t("keys.limit.concurrent", { count: concurrent }),
    perMinute && t("keys.limit.perMinute", { count: perMinute }),
  ].filter((line): line is string => !!line);
}

/** The fields of a key's limits, which a refusal can concern as it can the key itself. */
export const limitFields = [
  "limit",
  "reset",
  "expiry",
  "models",
  "concurrent",
  "perMinute",
] as const;
export type Field = "key" | (typeof limitFields)[number];

/** What of the draft each field holds. */
const heldBy: Record<(typeof limitFields)[number], (keyof LimitDraft)[]> = {
  limit: ["counted", "tokens", "usd"],
  reset: ["reset"],
  expiry: ["span", "date"],
  models: ["models"],
  concurrent: ["concurrent"],
  perMinute: ["perMinute"],
};

/**
 * `draft`, which was made from `was`, once the server holds `now` instead: a field that was changed
 * in the form stays, and the rest is `now`'s.
 */
export function rebaseLimits(
  was: ClientKeySpec | undefined,
  now: ClientKeySpec | undefined,
  draft: LimitDraft,
): LimitDraft {
  const before = draftOf(was);
  const kept = limitFields
    .filter(
      (field) =>
        draft.unread.includes(field) ||
        heldBy[field].some((part) => !equal(draft[part], before[part])),
    )
    .flatMap((field) => heldBy[field]);
  return {
    ...draftOf(now),
    ...Object.fromEntries(kept.map((part) => [part, draft[part]])),
    unread: draft.unread,
  };
}

const pointers: Record<string, Field> = {
  "/key": "key",
  "/limit": "limit",
  "/limit/tokens": "limit",
  "/limit/usd": "limit",
  "/limit/reset": "reset",
  "/expires-at": "expiry",
  "/models": "models",
  "/max-concurrent-requests": "concurrent",
  "/requests-per-minute": "perMinute",
};

/** The field a refused write is about; null where it is about none. */
export function refusedField(code: string, pointer: string | undefined): Field | null {
  // One name of the list is refused at its place in it: "/models/0".
  const at = pointer?.replace(/^\/models\/\d+$/, "/models");
  if (at && Object.hasOwn(pointers, at)) return pointers[at] ?? null;
  return code === "duplicate_key" || code === "invalid_value" ? "key" : null;
}
