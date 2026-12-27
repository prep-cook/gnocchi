// What the dashboard says of a client key: its state, its counts and its days.
import type { State } from "../components/Titled.tsx";
import { currentLocale, t } from "./i18n.ts";

const DAY = 86_400_000;
const two = (n: number) => String(n).padStart(2, "0");

/** The day of an instant, in the browser's time zone. */
export function dayOf(at: number | string) {
  const date = new Date(at);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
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

/** A count made short, with a space before a Chinese unit: "120 萬". */
export function compact(count: number) {
  const locale = currentLocale();
  const parts = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 2,
  }).formatToParts(count);
  const space = locale.startsWith("zh") ? " " : "";
  return parts.map(({ type, value }) => (type === "compact" ? space + value : value)).join("");
}

/** A date written out, as the table and the form name a day. */
export const written = (at: string) =>
  new Intl.DateTimeFormat(currentLocale(), { dateStyle: "medium" }).format(Date.parse(at));

export function expiryWords(expiresAt: string | undefined, now: number) {
  if (!expiresAt) return t("keys.expiry.never");
  // A day that has passed is named: the state beside it already says "expired".
  if (Date.parse(expiresAt) <= now) return written(expiresAt);
  const days = Math.round((Date.parse(dayOf(expiresAt)) - Date.parse(dayOf(now))) / DAY);
  return days ? t("keys.expiry.in", { days }) : t("keys.expiry.today");
}
