// A key's limits as the form holds them and as they are written, and what the table says of them.
import type { State } from "../../components/Titled.tsx";
import type { ClientKey, ClientKeySpec, ClientKeyUsage, Reset } from "../../lib/api/clientKeys.ts";
import { currentLocale, list, t } from "../../lib/i18n.ts";

export const resets: Reset[] = ["never", "day", "week", "month"];
/** When a key expires, as the form offers it: never, in so many days, or on a date. */
export const spans = ["never", "7", "30", "90", "date"] as const;

export type LimitDraft = {
  /** No value is no limit. */
  tokens: number | null;
  reset: Reset;
  span: (typeof spans)[number];
  /** The day of `span: "date"`, such as "2027-01-07". */
  date: string;
  /** No name is every model. */
  models: string[];
  /** No value is no limit, of requests at once as of those in a minute. */
  concurrent: number | null;
  perMinute: number | null;
};

/** `names` without the blanks around them, each once in any casing, as first written. */
export function namesKept(names: readonly string[]) {
  const kept = new Map<string, string>();
  for (const name of names.map((each) => each.trim())) {
    const same = name.toLowerCase();
    if (name && !kept.has(same)) kept.set(same, name);
  }
  return [...kept.values()];
}

/**
 * What the model field offers for `query`: what was typed, or the served name it spells, stands
 * first so that Enter takes it, and then the served names that hold it.
 */
export function modelChoices(served: readonly string[], query: string) {
  const typed = query.trim();
  if (!typed) return [...served];
  const sought = typed.toLowerCase();
  const found = served.filter((name) => name.toLowerCase().includes(sought));
  const spelled = found.find((name) => name.toLowerCase() === sought) ?? typed;
  return [spelled, ...found.filter((name) => name !== spelled)];
}

const DAY = 86_400_000;
const two = (n: number) => String(n).padStart(2, "0");

/** The day of an instant, in the browser's time zone. */
export function dayOf(at: number | string) {
  const date = new Date(at);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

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

export const draftOf = (spec: Partial<ClientKeySpec> = {}): LimitDraft => ({
  tokens: spec.limit?.tokens ?? null,
  reset: spec.limit?.reset ?? "never",
  span: spec["expires-at"] ? "date" : "never",
  date: spec["expires-at"] ? dayOf(spec["expires-at"]) : "",
  models: spec.models ?? [],
  concurrent: spec["max-concurrent-requests"] ?? null,
  perMinute: spec["requests-per-minute"] ?? null,
});

function expiryOf({ span, date }: LimitDraft, was: string | undefined, now: number) {
  if (span === "never") return undefined;
  if (span !== "date") return endOfDay(daysAhead(Number(span), now));
  // A day left as it was keeps the stored instant, which need not be the day's end.
  return was && dayOf(was) === date ? was : endOfDay(date);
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
  if (draft.tokens === null) return next;
  next.limit = { ...spec.limit, tokens: draft.tokens, reset: draft.reset };
  return next;
}

/** `spec` switched on or off. */
export function switched(spec: ClientKeySpec, on: boolean): ClientKeySpec {
  const next: ClientKeySpec = { ...spec, disabled: true };
  if (on) delete next.disabled;
  return next;
}

/** The server's states of a key, each with its look and word. */
const states: Record<string, { look: State; word: () => string }> = {
  ready: { look: "ready", word: () => t("keys.state.ready") },
  limit_reached: { look: "attention", word: () => t("keys.state.full") },
  expired: { look: "waiting", word: () => t("keys.state.expired") },
  disabled: { look: "off", word: () => t("keys.state.off") },
};
/** Null for a state that is unread or unknown. */
export const stateOf = (state: string | undefined) =>
  state !== undefined && Object.hasOwn(states, state) ? states[state] : null;

/** Whole percent of the limit, at most 100; a limit of nothing is used up. */
export const percentUsed = (used: number, limit: number) =>
  limit ? Math.min(100, Math.floor((used * 100) / limit)) : 100;

/**
 * Whether a report says of a key what the page's copy of the config does not: another limit, or a
 * state that its switch and expiry do not explain, as after another client's write.
 */
export function isBehind(
  keys: readonly ClientKey[],
  reports: readonly ClientKeyUsage[],
  at: number,
) {
  const specs = new Map(keys.map((key) => [key.id, key.spec]));
  return reports.some(({ id, limit, state }) => {
    const spec = specs.get(id);
    if (!spec) return false;
    if ((limit ?? null) !== (spec.limit?.tokens ?? null)) return true;
    const isOff = !!spec.disabled;
    const isPast = !!spec["expires-at"] && Date.parse(spec["expires-at"]) <= at;
    if (state === "disabled") return !isOff;
    if (state === "expired") return !isPast;
    return isOff || isPast;
  });
}

/** A count made short, with a space before a Chinese unit: "120 萬". */
function compact(count: number) {
  const locale = currentLocale();
  const parts = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 2,
  }).formatToParts(count);
  const space = locale.startsWith("zh") ? " " : "";
  return parts.map(({ type, value }) => (type === "compact" ? space + value : value)).join("");
}

/** The tokens used of the limit; "—" where the use is unread. */
export const usedWords = (used: number | null | undefined, limit: number) =>
  t("keys.limit.used", {
    used: used === null || used === undefined ? "—" : compact(used),
    limit: compact(limit),
  });

/** A date written out, as the table and the form name a day. */
const written = (at: string) =>
  new Intl.DateTimeFormat(currentLocale(), { dateStyle: "medium" }).format(Date.parse(at));

/** When the count starts anew; nothing for a count that never does. */
export const resetWords = (resetsAt: string | null | undefined) =>
  resetsAt ? t("keys.reset.on", { date: written(resetsAt) }) : undefined;

/** The lines of the limit cell's tooltip: when the count starts anew, and what limits requests. */
export function detailWords(spec: ClientKeySpec, resetsAt: string | null | undefined) {
  const { models } = spec;
  const concurrent = spec["max-concurrent-requests"];
  const perMinute = spec["requests-per-minute"];
  return [
    resetWords(resetsAt),
    models && t("keys.limit.models", { models: list(models) }),
    concurrent && t("keys.limit.concurrent", { count: concurrent }),
    perMinute && t("keys.limit.perMinute", { count: perMinute }),
  ].filter((line): line is string => !!line);
}

export function expiryWords(expiresAt: string | undefined, now: number) {
  if (!expiresAt) return t("keys.expiry.never");
  // A day that has passed is named: the state beside it already says "expired".
  if (Date.parse(expiresAt) <= now) return written(expiresAt);
  const days = Math.round((Date.parse(dayOf(expiresAt)) - Date.parse(dayOf(now))) / DAY);
  return days ? t("keys.expiry.in", { days }) : t("keys.expiry.today");
}

/** The fields of a key's limits, which a refusal can concern as it can the key itself. */
export const limitFields = [
  "tokens",
  "reset",
  "expiry",
  "models",
  "concurrent",
  "perMinute",
] as const;
export type Field = "key" | (typeof limitFields)[number];

const pointers: Record<string, Field> = {
  "/key": "key",
  "/limit": "tokens",
  "/limit/tokens": "tokens",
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
