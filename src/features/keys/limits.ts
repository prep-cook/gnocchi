// A key's limits as the form holds them and as they are written, and what the table says of them.
import type { State } from "../../components/Titled.tsx";
import type { ClientKey, ClientKeySpec, ClientKeyUsage, Reset } from "../../lib/api/clientKeys.ts";
import { currentLocale, t } from "../../lib/i18n.ts";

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
};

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

export const draftOf = (spec?: ClientKeySpec): LimitDraft => ({
  tokens: spec?.limit?.tokens ?? null,
  reset: spec?.limit?.reset ?? "never",
  span: spec?.["expires-at"] ? "date" : "never",
  date: spec?.["expires-at"] ? dayOf(spec["expires-at"]) : "",
});

function expiryOf({ span, date }: LimitDraft, was: string | undefined, now: number) {
  if (span === "never") return undefined;
  if (span !== "date") return endOfDay(daysAhead(Number(span), now));
  // A day left as it was keeps the stored instant, which need not be the day's end.
  return was && dayOf(was) === date ? was : endOfDay(date);
}

/** `spec` with the draft's limit and expiry; what the form does not hold is kept. */
export function specOf(spec: ClientKeySpec, draft: LimitDraft, now = Date.now()): ClientKeySpec {
  const next = { ...spec };
  delete next["expires-at"];
  delete next.limit;
  const expires = expiryOf(draft, spec["expires-at"], now);
  if (expires) next["expires-at"] = expires;
  if (draft.tokens === null) return next;
  // "never" is what an absent period means, so it is written only over another.
  const period = draft.reset !== "never" || spec.limit?.reset;
  next.limit = { ...spec.limit, tokens: draft.tokens, ...(period && { reset: draft.reset }) };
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

export function expiryWords(expiresAt: string | undefined, now: number) {
  if (!expiresAt) return t("keys.expiry.never");
  // A day that has passed is named: the state beside it already says "expired".
  if (Date.parse(expiresAt) <= now) return written(expiresAt);
  const days = Math.round((Date.parse(dayOf(expiresAt)) - Date.parse(dayOf(now))) / DAY);
  return days ? t("keys.expiry.in", { days }) : t("keys.expiry.today");
}

/** The form's fields that a refusal can concern. */
export type Field = "key" | "tokens" | "reset" | "expiry";

const pointers: Record<string, Field> = {
  "/key": "key",
  "/limit": "tokens",
  "/limit/tokens": "tokens",
  "/limit/reset": "reset",
  "/expires-at": "expiry",
};

/** The field a refused write is about; null where it is about none. */
export function refusedField(code: string, pointer: string | undefined): Field | null {
  if (pointer && Object.hasOwn(pointers, pointer)) return pointers[pointer] ?? null;
  return code === "duplicate_key" || code === "invalid_value" ? "key" : null;
}
