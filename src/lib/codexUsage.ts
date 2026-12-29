// What the provider's answers say of a Codex account's credits and usage resets.
import type { Data } from "./json.ts";

/** A usage reset that can be used; `expires` is epoch ms, Infinity where none is named. */
export type UsageReset = { id: string; expires: number };

export type CodexUsage = {
  /** Absent when the provider did not say. */
  credits?: { isUnlimited: boolean; balance: number };
  /** The provider spends no credits now, whatever the balance: a spending limit is reached. */
  isSpendStopped: boolean;
  /** How many usage resets are available; absent when the provider did not say. */
  resets?: number;
  /** Those resets, the one that expires first at the front; absent until they were read. */
  list?: UsageReset[];
  /** Whether credits are used after the limit, as the provider confirmed it in this tab. */
  allowed?: { value: boolean; at: number };
};

export const dataOf = (value: unknown): Data | undefined =>
  value && typeof value === "object" ? (value as Data) : undefined;

function creditsOf(credits: Data | undefined): CodexUsage["credits"] {
  if (!credits) return undefined;
  if (credits.unlimited === true) return { isUnlimited: true, balance: 0 };
  const balance = credits.has_credits === false ? 0 : Number(credits.balance ?? 0);
  return Number.isFinite(balance) ? { isUnlimited: false, balance } : undefined;
}

/** What the usage answer says beside the windows. */
export function codexUsage(payload: Data): CodexUsage {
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
export const canSpendCredits = ({ credits, isSpendStopped, allowed }: CodexUsage) =>
  !!credits &&
  (credits.isUnlimited || credits.balance > 0) &&
  !isSpendStopped &&
  allowed?.value !== false;

/** The resets of the provider's list that can still be used, the first to expire at the front. */
export function usableResets(answer: Data, now = Date.now()): UsageReset[] {
  const list = Array.isArray(answer.credits) ? (answer.credits as unknown[]) : [];
  return list
    .flatMap((each) => {
      const { id, status, expires_at: end } = dataOf(each) ?? {};
      if (typeof id !== "string" || status === "redeemed" || status === "redeeming") return [];
      return [{ id, expires: (typeof end === "string" && Date.parse(end)) || Infinity }];
    })
    .filter(({ expires }) => expires > now)
    .sort((a, b) => (a.expires < b.expires ? -1 : a.expires > b.expires ? 1 : 0));
}
