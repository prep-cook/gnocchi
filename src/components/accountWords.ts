// The words for what accountRow (src/lib/credentials.ts) reads of an account, in the current
// language.
import type { Cooldown, Credential } from "../lib/api/credentials.ts";
import { upstreamMessage, type AccountRow } from "../lib/credentials.ts";
import { t } from "../lib/i18n.ts";
import { roughSpan } from "../lib/time.ts";

const stateWords: Record<Exclude<AccountRow["state"]["state"], "other">, () => string> = {
  ready: () => t("accounts.state.ready"),
  limited: () => t("accounts.state.limited"),
  cooling: () => t("accounts.state.cooling"),
  signIn: () => t("accounts.state.signIn"),
  verify: () => t("accounts.state.verify"),
  suspended: () => t("accounts.state.suspended"),
  unavailable: () => t("accounts.state.unavailable"),
  error: () => t("accounts.state.error"),
  disabled: () => t("accounts.state.disabled"),
};

/** The state's word; a state this dashboard does not know keeps the server's. */
export const statusOf = ({ state }: AccountRow) =>
  state.state === "other" ? (state.status ?? "") : stateWords[state.state]();

/** The state in one short line: when it comes back, or its word. */
export function stateLine(v: AccountRow, now: number) {
  const { until } = v.state;
  return until && until > now
    ? t("accounts.state.backIn", { time: roughSpan(until - now) })
    : statusOf(v);
}

/** When the quota of an account that runs low comes back; "" for every other account. */
export const resetLine = (v: AccountRow, now: number) =>
  v.low && v.resets > now ? t("app.quota.resetsIn", { time: roughSpan(v.resets - now) }) : "";

/** What the short line leaves out: the exact time and the upstream's own words. */
export function stateHint(v: AccountRow, a: Credential, now: number) {
  const { until } = v.state;
  const at = until && until > now ? t("accounts.state.backAt", { at: until }) : "";
  return [at, v.ready ? "" : upstreamMessage(a)].filter(Boolean).join(" · ");
}

const reasons: Record<Cooldown["reason"], () => string> = {
  credential_quota: () => t("accounts.cooldown.credentialQuota"),
  quota: () => t("accounts.cooldown.quota"),
  unauthorized: () => t("accounts.cooldown.unauthorized"),
  payment_required: () => t("accounts.cooldown.paymentRequired"),
  not_found: () => t("accounts.cooldown.notFound"),
  transient_error: () => t("accounts.cooldown.transientError"),
  unknown: () => t("accounts.cooldown.unknown"),
};

/** Why the whole account waits, with the HTTP status that started it when the server kept one. */
function cooldownReason(a: Credential) {
  const c = a.cooldowns.find((x) => x.scope !== "model");
  if (!c) return "";
  const reason = (reasons[c.reason] ?? reasons.unknown)();
  return c.http_status
    ? t("accounts.cooldown.withStatus", { reason, status: c.http_status })
    : reason;
}

/** What brings the account back, or why it waits; "" when neither is known. */
export function nextOf(v: AccountRow, a: Credential) {
  switch (v.state.state) {
    case "signIn":
      return t("accounts.next.signIn");
    case "verify":
      return t("accounts.next.verify");
    case "suspended":
      return t("accounts.next.suspended");
    case "cooling":
    case "limited":
      return cooldownReason(a);
    default:
      return "";
  }
}
