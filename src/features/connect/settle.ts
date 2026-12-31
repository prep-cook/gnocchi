// The current sign-in, and what follows once the server confirms it: the new account is named and
// its usage read once. Apart from React so it can be tested.
import type { QueryClient } from "@tanstack/react-query";
import { rereadPrices } from "../../app/serverQueries.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import type { createQuotaChecker, QuotaReading } from "../../lib/quota.ts";
import { signedInAccount, type Phase, type Seen } from "./flow.ts";
import { reloadCredentials } from "./queries.ts";

export type Flow = {
  id: number;
  provider: string;
  url: string;
  /** The id the server gave the sign-in. */
  signIn: string;
  device: boolean;
  userCode?: string;
  expiresAt?: number;
  seen: Seen | null;
  phase: Phase;
  /** The server's reason for a failed sign-in. */
  problem: string;
  account: Credential | null;
  /** The usage read this sign-in made; null when none was made. */
  read: QuotaReading | null;
  /** When it started. */
  at: number;
  /** The server took the pasted address and is finishing the sign-in. */
  callbackSent: boolean;
  /** Why the account list could not be reread after the server confirmed; null when it was. */
  reread: unknown;
};

export type Ctx = {
  latest: Latest;
  setFlow: (flow: Flow | null) => void;
  quota: ReturnType<typeof createQuotaChecker>;
  queryClient: QueryClient;
};

/** The current sign-in outside the render, and how often one was left. */
export function latestFlow() {
  let flow: Flow | null = null;
  let left = 0;
  return {
    get: () => flow,
    set: (next: Flow | null) => void (flow = next),
    /** A start reads this first: when it has changed since, the start was left. */
    timesLeft: () => left,
    countLeave: () => void (left += 1),
  };
}
type Latest = ReturnType<typeof latestFlow>;

export function commit(ctx: Pick<Ctx, "latest" | "setFlow">, next: Flow | null) {
  ctx.latest.set(next);
  ctx.setFlow(next);
}

const isCurrent = (ctx: Ctx, id: number) => ctx.latest.get()?.id === id;

/** Change the sign-in `id` if it is still the current one; the changed sign-in, else null. */
export function update(ctx: Ctx, id: number, patch: Partial<Flow>) {
  const flow = ctx.latest.get();
  if (flow?.id !== id) return null;
  const next = { ...flow, ...patch };
  commit(ctx, next);
  return next;
}

/** Read the account's usage once and settle the sign-in on the answer. */
async function verify(ctx: Ctx, id: number, account: Credential | null) {
  const { quota } = ctx;
  let read: QuotaReading | null = null;
  // Within the 2-minute wait a check would hand back a read made for the old token.
  if (account && quota.canCheck(account) && !quota.wait(account)) {
    const before = quota.reading(account);
    await quota.check(account, () => isCurrent(ctx, id));
    // Every read stores a new object; an unchanged one means this check made no read.
    const after = quota.reading(account);
    if (after !== before) read = after ?? null;
  }
  // Only a token the provider rejects is "refused"; the account is connected after any other read,
  // also one where a 403 is about the usage alone, which its reason says.
  const isRefused =
    !!read && (read.code === 401 || read.code === 403) && read.error?.reason !== "status";
  update(ctx, id, { phase: isRefused ? "refused" : "ok", account, read });
}

/**
 * The server confirmed the sign-in: reread the account list, then read the account's usage. When
 * the list cannot be read the account is connected all the same, with the failure and a reread,
 * since the usage checker reads accounts from that list.
 */
export async function confirm(ctx: Ctx, id: number) {
  const flow = update(ctx, id, { phase: "verifying", reread: null });
  if (!flow) return;
  void rereadPrices(ctx.queryClient);
  let list: Credential[];
  try {
    list = (await reloadCredentials(ctx.queryClient)).credentials;
  } catch (e) {
    update(ctx, id, { phase: "ok", reread: e });
    return;
  }
  // The wizard may have been closed meanwhile, and then no usage is read.
  if (!isCurrent(ctx, id)) return;
  await verify(ctx, id, signedInAccount(flow.provider, flow.seen, list));
}
