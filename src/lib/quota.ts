// Live quota checks. A check asks the provider through the server (/admin/v0/probes with the
// credential's own token), so it only ever runs when the user presses a button.
import type { AccountUsage } from "./accountUsage.ts";
import { verificationOf } from "./antigravityUsage.ts";
import { ApiError, available, ConnectionError } from "./api/client.ts";
import type { Credential } from "./api/credentials.ts";
import { routes } from "./api/routes.ts";
import { equal } from "./compare.ts";
import { accountKey, provider, usageOf, type Limits } from "./credentials.ts";
import { t } from "./i18n.ts";
import { ProviderRefusal } from "./providerRequest.ts";
import { hasUsage, readUsage } from "./providerUsage.ts";
import { signalWindows, type Window } from "./quotaWindows.ts";
import { serverErrorText } from "./serverErrors.ts";
import { isTokenRefusal } from "./xaiUsage.ts";

const GAP = 120_000;

/**
 * Why a check failed, as a code the page words: the provider's HTTP status for a refused read
 * (`usageDenied` is Claude refusing a setup token, `verify` Google asking to verify the account, on
 * the page `link`), the connection to this server, an answer that is not usage data (`malformed`),
 * or the server's own code and message, which may carry the provider's.
 */
export type QuotaError =
  | { reason: "usageDenied" | "tokenRefused" | "status"; status: number }
  | { reason: "verify"; link?: string }
  | { reason: "timeout" | "unreachable" | "malformed" }
  | { reason: "failed"; code: string; detail: string };

/** Why a quota check failed, in the current language; an unknown failure keeps its own text. */
export function quotaErrorText(error: QuotaError): string {
  switch (error.reason) {
    case "usageDenied":
      return t("app.quota.usageDenied", { status: error.status });
    case "tokenRefused":
      return t("app.quota.tokenRefused", { status: error.status });
    case "status":
      return t("app.quota.providerStatus", { status: error.status });
    case "verify":
      return t("app.quota.verify");
    case "timeout":
      return t("app.connection.timeout");
    case "unreachable":
      return t("app.connection.unreachable");
    case "malformed":
      return t("app.quota.malformed");
    case "failed":
      return serverErrorText(error.code, error.detail);
  }
}

export type QuotaReading =
  | { at: number; windows: Window[]; usage?: AccountUsage; error?: QuotaError; code?: number }
  | { error: QuotaError; code?: number };

function refusal(p: string, { status, body }: ProviderRefusal): QuotaError {
  const verification = p === "antigravity" && status === 403 && verificationOf(body);
  if (verification) return { reason: "verify", ...verification };
  if (p === "claude" && status === 403) return { reason: "usageDenied", status };
  if (p === "xai" && status === 403 && !isTokenRefusal(body)) return { reason: "status", status };
  return { reason: status === 401 || status === 403 ? "tokenRefused" : "status", status };
}

/** What a failed request records; null for an ended session, whose answer has no reader. */
function failure(e: unknown): QuotaError | null {
  if (e instanceof ConnectionError) {
    if (e.reason === "signed-out" || e.reason === "session-changed") return null;
    return { reason: e.reason === "timeout" ? "timeout" : "unreachable" };
  }
  if (e instanceof ApiError) return { reason: "failed", code: e.code, detail: e.message };
  return { reason: "malformed" };
}
type QuotaPending = "queued" | "checking";

/**
 * `windows` with the values of `newer`, which can name fewer of them, and with those it adds. One
 * that came without its length is known by its slot, and keeps the title that says the length.
 */
function updated(windows: Window[], newer: Window[]): Window[] {
  const hasNoLength = ({ label, slot }: Window) => !!slot && equal(label, { name: slot });
  // `newer` holds main limits alone.
  const isNow = (w: Window) => (now: Window) =>
    !w.isFurther && (equal(w.label, now.label) || (hasNoLength(now) && w.slot === now.slot));
  return [
    ...windows.map((w) => {
      const now = newer.find(isNow(w));
      return now ? { ...w, ...now, label: hasNoLength(now) ? w.label : now.label } : w;
    }),
    ...newer.filter((now) => !windows.some((w) => isNow(w)(now))),
  ];
}

/** Where the checker reads the current credentials from. */
type QuotaSources = { credentials(): Credential[] };

/**
 * Checks run one at a time, and each account at most once every 2 minutes counted from when its
 * request is sent, so a burst of clicks never turns into a burst of provider requests. Readings
 * stay in this tab only.
 */
export function createQuotaChecker(sources: QuotaSources) {
  const readings = new Map<string, QuotaReading>();
  const pending = new Map<string, QuotaPending>();
  const tried = new Map<string, number>();
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();
  // Bumped by stop(): a queued check made before it is dropped.
  let epoch = 0;
  const changed = () => listeners.forEach((l) => l());

  /** The provider has a usage endpoint and this server offers the route a check needs. */
  const hasSource = (a: Credential) => hasUsage(a) && available(routes.callProvider);
  const canCheck = (a: Credential) => !a.disabled && hasSource(a);
  const gap = (k: string, now: number) => Math.max(0, (tried.get(k) ?? -Infinity) + GAP - now);
  /** Milliseconds until this account may be checked again; a queued or running check counts as a full wait. */
  const wait = (a: Credential, now = Date.now()) =>
    pending.has(accountKey(a)) ? GAP : gap(accountKey(a), now);

  /**
   * The newer value of each window: from the last successful check, or from what a request brought
   * since. Known limits stay visible beside a failed check.
   */
  function limits(a: Credential): Limits {
    const live = readings.get(accountKey(a));
    const checked = live && "windows" in live ? live : null;
    const passive = signalWindows(provider(a), a.quota);
    const at = Date.parse(a.quota?.observed_at ?? "") || 0;
    if (!passive.length || (checked && checked.at >= at)) return live || null;
    return { ...live, windows: checked ? updated(checked.windows, passive) : passive, at };
  }

  async function read(a: Credential) {
    // A failed read keeps the last windows beside it. `code` lets Connect tell a refused token
    // (401/403) from any other failed read.
    const fail = (error: QuotaError, code?: number) =>
      void readings.set(accountKey(a), { ...readings.get(accountKey(a)), error, code });
    try {
      const reading = await readUsage(a);
      // The setting as it is known now: no answer tells it, and it can be confirmed anew while the
      // check waits.
      const allowed = usageOf(limits(a))?.allowed;
      readings.set(accountKey(a), { ...reading, usage: { ...reading.usage, allowed } });
    } catch (e) {
      if (e instanceof ProviderRefusal) return fail(refusal(provider(a), e), e.status);
      const error = failure(e);
      if (error) fail(error);
    }
  }

  /**
   * `isWanted` is asked when the check's turn comes: whoever asked for it may be gone by then.
   * `isAllowed` is asked then too, of the account as it is by that time.
   */
  function check(a: Credential, isWanted = () => true, isAllowed = canCheck) {
    const k = accountKey(a);
    if (wait(a)) return queue;
    const at = epoch;
    pending.set(k, "queued");
    changed();
    return (queue = queue.then(async () => {
      if (at !== epoch) return;
      try {
        if (!isWanted()) return;
        // Right before the request goes out, the account as it is now must still exist, be
        // checkable and be due; only then is the time stamped.
        const now = sources.credentials().find((x) => accountKey(x) === k);
        if (!now || !isAllowed(now) || gap(k, Date.now())) return;
        tried.set(k, Date.now());
        pending.set(k, "checking");
        changed();
        await read(now);
      } finally {
        if (at === epoch) {
          pending.delete(k);
          changed();
        }
      }
    }));
  }

  /**
   * A check that does not wait out the 2 minutes, for what a reset has just changed. The usage of an
   * account that is switched off can be reset, so it is read as well.
   */
  async function recheck(a: Credential) {
    // One under way may have read the usage from before the change.
    await queue;
    tried.delete(accountKey(a));
    await check(a, undefined, hasSource);
  }

  /** Corrects what the last check read of an account, by what a request has told since. */
  function note(a: Credential, changes: AccountUsage) {
    const reading = readings.get(accountKey(a));
    if (!reading || !("windows" in reading)) return;
    readings.set(accountKey(a), { ...reading, usage: { ...reading.usage, ...changes } });
    changed();
  }

  /**
   * Takes back that `a` is to be verified: since the check a request of it has succeeded, or its
   * cooldown was reset.
   */
  function verified(a: Credential) {
    const k = accountKey(a);
    const reading = readings.get(k);
    if (reading?.error?.reason !== "verify") return;
    if ("windows" in reading) readings.set(k, { ...reading, error: undefined, code: undefined });
    else readings.delete(k);
    changed();
  }

  /** One check per supported credential that is due, one after another. */
  async function checkAll(list: Credential[]) {
    for (const a of list) if (canCheck(a)) check(a);
    await queue;
  }

  return {
    hasSource,
    canCheck,
    wait,
    limits,
    check,
    checkAll,
    recheck,
    note,
    verified,
    reading: (a: Credential) => readings.get(accountKey(a)),
    pending: (a: Credential) => pending.get(accountKey(a)),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /**
     * For sign-out: every queued check is dropped without reading the sources or sending. A
     * check already sent still finishes, unannounced. Checks asked later run again, as React's
     * StrictMode remounts the provider with the same checker.
     */
    stop() {
      epoch++;
      pending.clear();
      changed();
    },
  };
}
