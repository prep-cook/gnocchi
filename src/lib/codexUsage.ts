// What the provider's answers say of a Codex account's credits, usage resets and subscription.
import {
  byExpiry,
  dataOf,
  expiryOf,
  listOf,
  type AccountUsage,
  type UsageReset,
} from "./accountUsage.ts";
import type { Data } from "./json.ts";

function creditsOf(credits: Data | undefined): AccountUsage["credits"] {
  if (!credits) return undefined;
  if (credits.unlimited === true) return { isUnlimited: true, balance: 0 };
  const balance = credits.has_credits === false ? 0 : Number(credits.balance ?? 0);
  return Number.isFinite(balance) ? { isUnlimited: false, balance } : undefined;
}

/** What the usage answer says beside the windows. */
export function codexUsage(payload: Data): AccountUsage {
  const credits = dataOf(payload.credits);
  const count = dataOf(payload.rate_limit_reset_credits)?.available_count;
  return {
    credits: creditsOf(credits),
    isSpendStopped:
      credits?.overage_limit_reached === true || dataOf(payload.spend_control)?.reached === true,
    resets: typeof count === "number" ? count : undefined,
  };
}

/** Whether requests go on past a full window. */
export const canSpendCredits = ({ credits, isSpendStopped, allowed }: AccountUsage) =>
  !!credits &&
  (credits.isUnlimited || credits.balance > 0) &&
  !isSpendStopped &&
  allowed?.value !== false;

/** The resets of the provider's list that can still be used, the first to expire at the front. */
export function usableResets(answer: Data, now = Date.now()): UsageReset[] {
  const resets = listOf(answer.credits).flatMap((each) => {
    const { id, status, expires_at } = dataOf(each) ?? {};
    if (typeof id !== "string" || status === "redeemed" || status === "redeeming") return [];
    return [{ id, expires: expiryOf(expires_at) }];
  });
  return byExpiry(resets, now);
}

/** When the subscription ends, in epoch ms: the provider writes a date, or seconds or ms. */
export function subscriptionEnd({ active_until: end }: Data): number | undefined {
  const at = typeof end === "number" ? (end < 1e11 ? end * 1000 : end) : Date.parse(String(end));
  // No date holds a time past this.
  return at > 0 && at <= 8.64e15 ? at : undefined;
}
