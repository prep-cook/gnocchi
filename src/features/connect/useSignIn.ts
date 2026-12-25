// One provider sign-in at a time: start, poll, paste a callback, then name the new account and read
// its usage once. Every step checks that its sign-in is still the current one, so an answer for a
// replaced sign-in or one that was left never moves a newer one.
import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useQuota } from "../../app/QuotaProvider.tsx";
import { useSession } from "../../app/Session.tsx";
import { ApiError } from "../../lib/api/client.ts";
import { cancelSignIn, readSignIn, startSignIn, submitCallback } from "../../lib/api/oauth.ts";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { isForwarded, signInUrl } from "./flow.ts";
import { credentialNames, reason, useGone, useSignInStatus, type StatusAnswer } from "./queries.ts";
import { commit, confirm, latestFlow, update, type Ctx, type Flow } from "./settle.ts";

let sequence = 0;

function onAnswer(ctx: Ctx, id: number, answer: StatusAnswer) {
  const flow = ctx.latest.get();
  if (flow?.id !== id || flow.phase !== "wait" || answer.status === "wait") return;
  if (answer.status === "ok") void confirm(ctx, id, answer.account);
  else if (answer.status === "unknown") update(ctx, id, { phase: "unknown" });
  else update(ctx, id, { phase: "error", problem: answer.error });
}

/**
 * What a cancellation came to. The server refuses one alike for a sign-in that has ended and one
 * whose credential is being stored, so its status tells them apart. `completed` counts as storing:
 * the account was stored just before the cancellation, or since.
 */
async function cancel(signIn: string): Promise<"cancelled" | "storing" | "ended"> {
  try {
    if ((await cancelSignIn(signIn)).cancelled) return "cancelled";
    return (await readSignIn(signIn)).status === "failed" ? "ended" : "storing";
  } catch (e) {
    if (e instanceof ApiError && e.code === "not_found") return "ended";
    throw e;
  }
}

/**
 * End a sign-in nobody follows any more. A notice tells of one that can still add an account: its
 * credential is being stored, or the cancellation failed, which offers to cancel it again
 * (`isAgain`) and then tells how it went.
 */
async function abandon(signIn: string, provider: string, isAgain = false): Promise<void> {
  const values = { provider: label(provider) };
  try {
    const end = await cancel(signIn);
    if (end === "storing") notify("info", t("connect.cancel.storing", values));
    else if (!isAgain) return;
    else if (end === "cancelled") notify("success", t("connect.cancel.done", values));
    else notify("info", t("connect.cancel.ended", values));
  } catch {
    notify("error", t("connect.cancel.failed", values), {
      label: t("connect.cancel.again"),
      run: () => void abandon(signIn, provider, true),
    });
  }
}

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
  if (!isCurrent()) return abandon(r.id, provider);
  const url = signInUrl(r.url, location.href);
  if (!url) {
    void abandon(r.id, provider);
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
    if (left?.phase === "wait") return abandon(left.signIn, left.provider);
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
  const [isStarted, setStarted] = useState(false);
  const [failure, setFailure] = useState("");
  const [gone, addGone] = useGone();
  const ctx: Ctx = { latest, setFlow, quota, queryClient };
  const leave = useLeave(ctx);
  const status = useSignInStatus(flow, flow?.phase === "wait", (id, answer) =>
    onAnswer(ctx, id, answer),
  );
  return {
    flow,
    /** False until a sign-in is asked for: a wizard opened by its address alone starts none. */
    isStarted,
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
      setStarted(true);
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
