// One provider sign-in at a time: start, poll, paste a callback, then name the new account and read
// its usage once. Every step checks that its sign-in is still the current one, so an answer for a
// replaced sign-in or one that was left never moves a newer one.
import { useCallback, useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useQuota } from "../../app/QuotaProvider.tsx";
import { useSession } from "../../app/Session.tsx";
import { ApiError } from "../../lib/api/client.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import { cancelSignIn, startSignIn, submitCallback } from "../../lib/api/oauth.ts";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import type { QuotaReading } from "../../lib/quota.ts";
import { isForwarded, signedInAccount, signInUrl, type Phase, type Seen } from "./flow.ts";
import {
  credentialNames,
  reason,
  reloadCredentials,
  useGone,
  useSignInStatus,
  type StatusAnswer,
} from "./queries.ts";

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

type Ctx = {
  latest: Latest;
  setFlow: (flow: Flow | null) => void;
  quota: ReturnType<typeof useQuota>;
  queryClient: QueryClient;
};

let sequence = 0;

/** The current sign-in outside the render, and how often one was left. */
function latestFlow() {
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

function commit(ctx: Pick<Ctx, "latest" | "setFlow">, next: Flow | null) {
  ctx.latest.set(next);
  ctx.setFlow(next);
}

/** Change the sign-in `id` if it is still the current one; the changed sign-in, else null. */
function update(ctx: Ctx, id: number, patch: Partial<Flow>) {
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
    await quota.check(account);
    // Every read stores a new object; an unchanged one means this check made no read.
    const after = quota.reading(account);
    if (after !== before) read = after ?? null;
  }
  // Only a token the provider rejects is "refused"; the account is connected after any other read.
  const isRefused = !!read && (read.code === 401 || read.code === 403);
  update(ctx, id, { phase: isRefused ? "refused" : "ok", account, read });
}

/**
 * The server confirmed the sign-in: reread the account list, then read the account's usage. When
 * the list cannot be read the account is connected all the same, with the failure and a reread,
 * since the usage checker reads accounts from that list.
 */
async function confirm(ctx: Ctx, id: number, known: Credential | null) {
  const flow = update(ctx, id, { phase: "verifying", reread: null });
  if (!flow) return;
  let list: Credential[];
  try {
    list = (await reloadCredentials(ctx.queryClient)).credentials;
  } catch (e) {
    update(ctx, id, { phase: "ok", account: known, reread: e });
    return;
  }
  await verify(ctx, id, known ?? signedInAccount(flow.provider, flow.seen, list));
}

function onAnswer(ctx: Ctx, id: number, answer: StatusAnswer) {
  const flow = ctx.latest.get();
  if (flow?.id !== id || flow.phase !== "wait" || answer.status === "wait") return;
  if (answer.status === "ok") void confirm(ctx, id, answer.account);
  else if (answer.status === "unknown") update(ctx, id, { phase: "unknown" });
  else update(ctx, id, { phase: "error", problem: answer.error });
}

/** End a sign-in nobody follows any more; only a sign-out waits for the answer. */
const abandon = (signIn: string) =>
  cancelSignIn(signIn).then(
    () => undefined,
    () => undefined,
  );

/** Starts a sign-in, and cancels it at once when it was left before the server answered. */
async function begin(
  ctx: Ctx,
  provider: string,
  isCurrent: () => boolean,
  notOnServer: () => void,
) {
  const seen = await credentialNames();
  if (!isCurrent()) return;
  const r = await startSignIn(provider, isForwarded(provider)).catch((e: unknown) => {
    if (!(e instanceof ApiError && e.code === "provider_not_found")) throw e;
    notOnServer();
    throw new Error(t("connect.providers.notOnServer", { provider: label(provider) }));
  });
  if (!isCurrent()) return abandon(r.id);
  const url = signInUrl(r.url, location.href);
  if (!url) {
    void abandon(r.id);
    throw new Error(t("connect.start.unsafe"));
  }
  const now = Date.now();
  commit(ctx, {
    id: ++sequence,
    provider,
    url,
    signIn: r.id,
    device: r.flow === "device",
    userCode: r.user_code,
    expiresAt: r.expires_in ? now + r.expires_in * 1000 : undefined,
    seen,
    phase: "wait",
    problem: "",
    account: null,
    read: null,
    at: now,
    callbackSent: false,
    reread: null,
  });
}

/** Hands over the pasted address; why the server refused it, "" when it did not. */
async function sendCallback(ctx: Ctx, address: string): Promise<string> {
  const flow = ctx.latest.get();
  if (flow?.phase !== "wait") return "";
  try {
    await submitCallback(flow.signIn, address);
  } catch (e) {
    return reason(e);
  }
  update(ctx, flow.id, { callbackSent: true });
  return "";
}

/**
 * Forgets the current sign-in, cancelling one that waits, and voids a start still on its way.
 * Leaving the wizard and signing out do it too. Signing out runs it while the session is live and
 * revokes that only after the cancel request has its answer.
 */
function useLeave({ latest, setFlow }: Pick<Ctx, "latest" | "setFlow">) {
  const { beforeSignOut } = useSession();
  const leave = useCallback(() => {
    latest.countLeave();
    const left = latest.get();
    commit({ latest, setFlow }, null);
    if (left?.phase === "wait") return abandon(left.signIn);
  }, [latest, setFlow]);
  useEffect(() => {
    const stop = beforeSignOut(leave);
    return () => {
      stop();
      void leave();
    };
  }, [leave, beforeSignOut]);
  return leave;
}

/** The wizard's sign-in: `flow` is null until the server has started one. */
export function useSignIn() {
  const queryClient = useQueryClient();
  const quota = useQuota();
  const [flow, setFlow] = useState<Flow | null>(null);
  const [latest] = useState(latestFlow);
  const [failure, setFailure] = useState("");
  const [gone, addGone] = useGone();
  const ctx: Ctx = { latest, setFlow, quota, queryClient };
  const leave = useLeave(ctx);
  const status = useSignInStatus(flow, flow?.phase === "wait", (id, answer) =>
    onAnswer(ctx, id, answer),
  );
  return {
    flow,
    gone,
    /** Why the last start failed; "" when it did not. */
    failure,
    /** The time the code expiry counts from: the latest status read. */
    polledAt: status.dataUpdatedAt,
    /** Why the latest status read failed; the sign-in keeps waiting. Null while reads succeed. */
    statusError: status.isError ? status.error : null,
    retryStatus: () => void status.refetch(),
    leave: () => void leave(),
    start: async (provider: string) => {
      setFailure("");
      const left = leave();
      const own = latest.timesLeft();
      const isCurrent = () => latest.timesLeft() === own;
      // The server catches some providers' redirects on one port, so the last sign-in ends first.
      await left;
      try {
        await begin(ctx, provider, isCurrent, () => addGone(provider));
      } catch (e) {
        if (isCurrent()) setFailure(reason(e));
      }
    },
    sendCallback: (address: string) => sendCallback(ctx, address),
    /** Reread the account list after it failed; the sign-in itself is not started again. */
    reread: () => {
      const current = latest.get();
      if (current?.phase === "ok" && current.reread !== null)
        void confirm(ctx, current.id, current.account);
    },
  };
}

export type SignIn = ReturnType<typeof useSignIn>;
