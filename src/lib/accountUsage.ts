// What a quota check reads of an account beside its windows.
import type { Data } from "./json.ts";

/** A usage reset that is left; `expires` is epoch ms, Infinity where none is named. */
export type UsageReset = {
  id: string;
  expires: number;
  /** How often it can be used, where the provider counts that; else once. */
  left?: number;
  /** Why it cannot be used yet: it is for a used-up limit, or the provider does not say why. */
  waits?: "limit" | "other";
};

/** A part is absent when the provider did not say; unknown is never 0. */
export type AccountUsage = {
  /** The plan's name, where the provider tells it and the server does not. */
  plan?: string;
  /** The organization of a Claude account, which a reset is asked for; "" where none is named. */
  organization?: string;
  /** When the paid subscription ends, in epoch ms. */
  subscribedUntil?: number;
  /** How many usage resets are left. */
  resets?: number;
  /** Those resets, the one that expires first at the front; absent until they were read. */
  list?: UsageReset[];
  credits?: { isUnlimited: boolean; balance: number };
  /** The provider spends no credits now, whatever the balance: a spending limit is reached. */
  isSpendStopped?: boolean;
  /** Whether credits are used after the limit, as the provider confirmed it in this tab. */
  allowed?: { value: boolean; at: number };
};

export const dataOf = (value: unknown): Data | undefined =>
  value && typeof value === "object" ? (value as Data) : undefined;

/** Text of an answer, "" for anything else. */
export const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The resets still to come to their end at `now`, the first to expire at the front. */
export const byExpiry = (resets: UsageReset[], now: number) =>
  resets
    .filter(({ expires }) => expires > now)
    .sort((a, b) => (a.expires < b.expires ? -1 : a.expires > b.expires ? 1 : 0));

/** `list` with the number of uses it holds. */
export const counted = (list: UsageReset[]) => ({
  resets: list.reduce((sum, { left = 1 }) => sum + left, 0),
  list,
});

/** What is left of `list` after one use of the reset `id`. */
export const afterUse = (list: UsageReset[], id: string) =>
  counted(
    list.flatMap((each) => {
      if (each.id !== id) return [each];
      const left = (each.left ?? 1) - 1;
      return left > 0 ? [{ ...each, left }] : [];
    }),
  );

/** When a reset ends, as the provider writes it. */
export const expiryOf = (end: unknown) => Date.parse(textOf(end)) || Infinity;
