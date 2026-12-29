// Live quota checks. A check asks the provider through the server (/admin/v0/probes with the
// credential's own token), so it only ever runs when the user presses a button.
import { ApiError, available, ConnectionError } from "./api/client.ts";
import type { Credential } from "./api/credentials.ts";
import { callProvider } from "./api/requests.ts";
import { routes } from "./api/routes.ts";
import { accountKey, codexHeaders, listResets } from "./codexCredits.ts";
import { codexUsage, type CodexUsage } from "./codexUsage.ts";
import { equal } from "./compare.ts";
import { codexOf, provider, type Limits } from "./credentials.ts";
import { t } from "./i18n.ts";
import type { Data } from "./json.ts";
import { quotaWindows, signalWindows, type Window } from "./quotaWindows.ts";
import { serverErrorText } from "./serverErrors.ts";

// Usage endpoints the server calls with the credential's own token ($TOKEN$ is substituted server-side).
const usageURL: Record<string, string> = {
  claude: "https://api.anthropic.com/api/oauth/usage",
  codex: "https://chatgpt.com/backend-api/wham/usage",
  kimi: "https://api.kimi.com/coding/v1/usages",
  "kimi-ai": "https://api.kimi.ai/coding/v1/usages",
};
const GAP = 120_000;

/**
 * Why a check failed, as a code the page words: the provider's HTTP status for a refused read
 * (`usageDenied` is Claude refusing a setup token), the connection to this server, an answer
 * that is not usage data (`malformed`), or the server's own code and message, which may carry
 * the provider's.
 */
export type QuotaError =
  | { reason: "usageDenied" | "tokenRefused" | "status"; status: number }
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
  | { at: number; windows: Window[]; codex?: CodexUsage; error?: QuotaError; code?: number }
  | { error: QuotaError; code?: number };

const refusal = (p: string, status: number): QuotaError => ({
  reason:
    p === "claude" && status === 403
      ? "usageDenied"
      : status === 401 || status === 403
        ? "tokenRefused"
        : "status",
  status,
});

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
  const isNow = (w: Window) => (now: Window) =>
    equal(w.label, now.label) || (hasNoLength(now) && w.slot === now.slot);
  return [
    ...windows.map((w) => {
      const now = newer.find(isNow(w));
      return now ? { ...w, ...now, label: hasNoLength(now) ? w.label : now.label } : w;
    }),
    ...newer.filter((now) => !windows.some((w) => isNow(w)(now))),
  ];
}

/**
 * Credits and resets as `payload` reports them, with the list of the resets where there are any. A
 * list that cannot be read leaves their number standing.
 */
async function readCodex(a: Credential, payload: Data): Promise<CodexUsage> {
  const usage = codexUsage(payload);
  if (!usage.resets) return usage;
  return { ...usage, list: await listResets(a).catch(() => undefined) };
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
  const hasSource = (a: Credential) => !!usageURL[provider(a)] && available(routes.callProvider);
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
    const p = provider(a);
    // A failed read keeps the last windows beside it. `code` lets Connect tell a refused token
    // (401/403) from any other failed read.
    const fail = (error: QuotaError, code?: number) =>
      void readings.set(accountKey(a), { ...readings.get(accountKey(a)), error, code });
    let raw: unknown;
    try {
      const header: Record<string, string> =
        p === "codex"
          ? codexHeaders(a)
          : { Authorization: "Bearer $TOKEN$", "Content-Type": "application/json" };
      if (p === "claude")
        Object.assign(header, {
          "anthropic-beta": "oauth-2025-04-20",
          "User-Agent": "claude-cli/2.1.280 (external, cli)",
        });
      const r = await callProvider({
        auth_index: a.auth_index,
        method: "GET",
        url: usageURL[p],
        header,
      });
      if (r.status_code < 200 || r.status_code >= 300)
        return fail(refusal(p, r.status_code), r.status_code);
      raw = r.body;
    } catch (e) {
      const error = failure(e);
      return error ? fail(error) : undefined;
    }
    // The provider's answer is checked here, not the server's: a body that does not parse or
    // has an unexpected shape is `malformed`, never the browser's own message.
    try {
      const data = (typeof raw === "string" ? JSON.parse(raw) : raw) as Data;
      const reading = { at: Date.now(), windows: quotaWindows(p, data) };
      const codex = p === "codex" ? await readCodex(a, data) : undefined;
      // The setting as it is known now: it can be confirmed anew while the check waits.
      const allowed = codexOf(limits(a))?.allowed;
      readings.set(accountKey(a), { ...reading, codex: codex && { ...codex, allowed } });
    } catch {
      fail({ reason: "malformed" });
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

  /** Corrects what the last check read of a Codex account, by what a request has told since. */
  function noteCodex(a: Credential, changes: Partial<CodexUsage>) {
    const reading = readings.get(accountKey(a));
    if (!reading || !("windows" in reading) || !reading.codex) return;
    readings.set(accountKey(a), { ...reading, codex: { ...reading.codex, ...changes } });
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
    noteCodex,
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
