import { textOf, type AccountUsage } from "./accountUsage.ts";
import type { Credential } from "./api/credentials.ts";
import { canSpendCredits } from "./codexUsage.ts";
import type { Data } from "./json.ts";
import type { QuotaError } from "./quota.ts";
import type { Window } from "./quotaWindows.ts";
import { spanParts } from "./time.ts";

type CredentialData = Data & {
  account?: string;
  status_message?: string;
  status?: string;
  next_retry_after?: string;
  id_token?: { plan_type?: string };
};

/** A window this many percent used makes a ready account Low, and its bar amber. */
export const LOW_FROM = 85;

type Lamp = "ok" | "warn" | "bad" | "off";

const names: Record<string, string> = {
  claude: "Claude",
  anthropic: "Claude",
  codex: "Codex",
  openai: "OpenAI",
  gemini: "Gemini",
  vertex: "Vertex",
  aistudio: "AI Studio",
  antigravity: "Antigravity",
  kimi: "Kimi",
  "kimi-ai": "Kimi (kimi.ai)",
  xai: "xAI",
  meta: "Meta",
  devin: "Devin",
  qwen: "Qwen",
  openrouter: "OpenRouter",
  kiro: "Kiro",
  copilot: "Copilot",
  "openai-compatibility": "OpenAI-compatible",
  interactions: "Interactions",
  // The name the usage report gives an Interactions key.
  "gemini-interactions": "Interactions",
  // A protocol of the payload rules, not a provider.
  responses: "OpenAI Responses",
};
// A group's name is the operator's: one like "constructor" must find no inherited member.
export const label = (id: string) => (Object.hasOwn(names, id) ? names[id] : id);
/** What a search finds a provider by: its label, or a full name that holds the label. */
export const searchName = (id: string) => (id === "copilot" ? "GitHub Copilot" : label(id));
export const provider = (a: { provider: string }) => a.provider.replace("anthropic", "claude");
export const credName = (a: CredentialData) => String(a.email || a.label || a.account || a.name);
/**
 * What this tab knows of an account is kept under this. A file that is replaced keeps its
 * `auth_index`, while what was known of the account before says nothing of the one it holds now.
 */
export const accountKey = (a: Credential) =>
  `${a.auth_index || a.name} ${a.id_token?.chatgpt_account_id || a.email || ""}`;
/**
 * The plan as a name, "Pro": the one the server knows (from Codex's ID token), else the one that a
 * check read; "" where neither names one.
 */
export function planName(a: { id_token?: { plan_type?: string } }, q: Limits = null) {
  const plan = a.id_token?.plan_type?.trim() || usageOf(q)?.plan || "";
  return plan.slice(0, 1).toUpperCase() + plan.slice(1);
}

/**
 * One state per credential. `state` names the lamp's word: "Disabled", "Suspended", "Limited until
 * <until> · next check in <time to nextCheck>" (or "on next request" when `nextCheck` is null),
 * "Cooling <time to until>", "Sign in again", "Verification needed", "Unavailable", "Error", "Ready",
 * or for "other" the server's own `status`. `detail` is the server's status message; `modelsCooling`
 * counts models of a usable account that are cooling on their own (`coolingModels`).
 */
export type CredState = {
  lamp: Lamp;
  state:
    | "disabled"
    | "suspended"
    | "limited"
    | "cooling"
    | "signIn"
    | "verify"
    | "unavailable"
    | "error"
    | "ready"
    | "other";
  detail: string;
  status?: string;
  until?: number;
  nextCheck?: number | null;
  modelsCooling?: number;
};
/** The message the server leaves on an account that the operator switched off. */
const SWITCHED_OFF = "disabled via management API";
/** What the upstream last said, without the server's own note that the operator switched it off. */
export const upstreamMessage = (a: CredentialData) =>
  a.status_message === SWITCHED_OFF ? "" : String(a.status_message || "");

/** A model that cools while its account serves; `until` is when it is back. */
export type CoolingModel = { model: string; until: number };

/** The models that cool on their own, the soonest back first. */
export function coolingModels(a: { cooldowns: object[] }, now = Date.now()): CoolingModel[] {
  const all = a.cooldowns as {
    scope?: unknown;
    model_key?: string;
    recover_at?: string;
    retry_at: string;
  }[];
  return all
    .filter((c) => c.scope === "model" && Date.parse(c.retry_at) > now)
    .map((c) => ({ model: c.model_key ?? "", until: Date.parse(c.recover_at ?? c.retry_at) }))
    .sort((a, b) => a.until - b.until || a.model.localeCompare(b.model));
}

/** `link` where it leads to Google's sign-in; no other may lead the operator away from here. */
export const googleLink = (link: unknown) =>
  textOf(link).startsWith("https://accounts.google.com/") ? textOf(link) : undefined;

/** The page to verify the account on, while the provider asks for that. */
export const verifyLink = (a: CredentialData) => googleLink(a.verification_url);

/** One state per credential, derived only from fields /credentials reports. */
export function credState(a: CredentialData & { cooldowns: object[] }, now = Date.now()): CredState {
  const state = stateOf(a, now);
  // Waiting does not verify an account, so this stands before a cooldown. One that is switched off
  // or signed out needs that dealt with first.
  if (!verifyLink(a) || ["disabled", "suspended", "signIn"].includes(state.state)) return state;
  return { lamp: "bad", state: "verify", detail: String(a.status_message || "") };
}

function stateOf(a: CredentialData & { cooldowns: object[] }, now: number): CredState {
  // Switched off with another reason than the operator's own switch: the server took it out of
  // service, and only a person can put it back.
  if (a.disabled) {
    const detail = upstreamMessage(a);
    return detail
      ? { lamp: "bad", state: "suspended", detail }
      : { lamp: "off", state: "disabled", detail: "" };
  }
  const all = a.cooldowns as {
    scope?: unknown;
    recover_at: string;
    retry_at: string;
  }[];
  // recover_at is the upstream's stated reset when the trust bound cut it.
  const limited = all
    .filter((c) => c.scope !== "model" && Date.parse(c.recover_at) > now)
    .map((c) => [Date.parse(c.recover_at), Date.parse(c.retry_at)])[0];
  const detail = String(a.status_message || "");
  if (limited)
    return {
      lamp: "warn",
      state: "limited",
      detail,
      until: limited[0],
      nextCheck: limited[1] > now ? limited[1] : null,
    };
  const cooldowns = all.filter((c) => Date.parse(c.retry_at) > now);
  const whole = cooldowns.filter((c) => c.scope !== "model");
  const until = Math.min(
    ...whole.map((c) => Date.parse(c.retry_at)),
    a.unavailable && a.next_retry_after ? Date.parse(a.next_retry_after) : Infinity,
  );
  if (until < Infinity && until > now) return { lamp: "warn", state: "cooling", detail, until };
  if (a.unavailable || a.status === "error")
    return {
      lamp: "bad",
      // An expired or revoked sign-in is fixed by connecting the account again.
      state: /\b401\b|unauthori[sz]ed|invalid_grant|revoked|refresh token/i.test(detail)
        ? "signIn"
        : a.unavailable
          ? "unavailable"
          : "error",
      detail,
    };
  const modelsCooling = coolingModels(a, now).length;
  if (["active", "ok", ""].includes(String(a.status ?? "")))
    return { lamp: "ok", state: "ready", detail: "", modelsCooling };
  return { lamp: "off", state: "other", status: String(a.status), detail: "", modelsCooling };
}

export type Buckets = { total: number[]; failed: number[] };
/** The server reports 20 ten-minute buckets per credential. */
export function buckets(a: { recent_requests: { success?: number; failed?: number }[] }): Buckets {
  const rows = a.recent_requests;
  return {
    total: rows.map((b) => (Number(b.success) || 0) + (Number(b.failed) || 0)),
    failed: rows.map((b) => Number(b.failed) || 0),
  };
}
export function sumBuckets(list: (Buckets | null)[]): Buckets | null {
  const known = list.filter((b): b is Buckets => !!b);
  if (!known.length) return null;
  const n = Math.max(...known.map((b) => b.total.length));
  const add = (k: keyof Buckets) =>
    Array.from({ length: n }, (_, i) =>
      known.reduce((s, b) => s + (b[k][i - (n - b[k].length)] || 0), 0),
    );
  return { total: add("total"), failed: add("failed") };
}
export const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
/** The minutes the longest of these histories counts, ten a bucket; 0 when none is reported. */
export const recentMinutes = (list: (Buckets | null)[]) =>
  10 * list.reduce((n, b) => Math.max(n, b?.total.length ?? 0), 0);

/** A quota read for one credential: windows with when they were read, or only an error. */
export type Limits =
  | { windows: Window[]; at: number; usage?: AccountUsage; error?: QuotaError }
  | { error: QuotaError }
  | null;
/** What was read of an account beside its windows; undefined before the first reading. */
export const usageOf = (q: Limits) => (q && "windows" in q ? q.usage : undefined);
/**
 * Why there is no quota number: "not checked", "not reported", "usage read failed", "no usage
 * windows reported", "no usage source". Unknown quota is never shown as 0% or 100%.
 */
export type QuotaWhy = "notChecked" | "notReported" | "readFailed" | "noWindows" | "noSource";
export type AccountRow = {
  state: CredState;
  /** The plan's name; "" where none is known. */
  plan: string;
  /** Why no window has a number. */
  why: QuotaWhy;
  /** Percent left of the reported window with the least left; null when no window has a number. */
  left: number | null;
  /** When the window that `left` is of resets, the last one of several; 0 when not known. */
  resets: number;
  /**
   * When the windows were read, if the sign-in was refused since, so they no longer change; null
   * while they are current.
   */
  staleAt: number | null;
  /** Weekly reset time for sorting; Infinity when unknown. */
  next: number;
  /** Can serve now: Ready or Low. */
  ready: boolean;
  /** Ready with a reported window at LOW_FROM or more. */
  low: boolean;
  /** A window is used up, and its requests go on with the account's credits. */
  onCredits: boolean;
};

const named = (w: Window, names: string[]) => "name" in w.label && names.includes(w.label.name);
const titled = (w: Window, pattern: RegExp) => "text" in w.label && pattern.test(w.label.text);
// Built-in windows by name; Kimi windows by the length their title gives ("7d").
const isWeek = (w: Window) =>
  named(w, ["weekAll", "weeklyLimit", "weekly"]) || titled(w, /week.*all|^weekly/i);
/** A window whose length `span` writes as 7 days. */
const isSevenDays = (seconds: number) => {
  const [first, ...rest] = spanParts(seconds * 1000);
  return !rest.length && first[1] === "day" && first[0] === 7;
};
const isAnyWeek = (w: Window) =>
  named(w, ["weekModel", "secondaryLimit"]) ||
  ("name" in w.label && w.label.name === "lengthLimit" && isSevenDays(w.label.seconds)) ||
  titled(w, /week|\b7 ?d\b|secondary/i);

/** The reset of the most used window. An account is held back until the last of equal ones. */
function resetOf(windows: Window[]) {
  const most = Math.max(...windows.map((w) => w.used!));
  const full = windows.filter((w) => w.used === most);
  return Math.max(0, ...full.map((w) => Date.parse(w.reset) || 0));
}

function why(a: CredentialData, q: Limits, source: boolean): QuotaWhy {
  if (a.disabled) return "notChecked";
  if (q && "error" in q && q.error) return "readFailed";
  if (q && "windows" in q) return q.windows.length ? "notReported" : "noWindows";
  return source ? "notChecked" : "noSource";
}

/** One that waits or is switched off gets no requests from this server, credits or not. */
function servesOnCredits(ready: boolean, q: Limits) {
  const usage = usageOf(q);
  return ready && !!usage && canSpendCredits(usage);
}

/**
 * One account, from what the server reports and what this tab read. Unknown quota is never 0% or
 * 100%: it says why.
 */
export function accountRow(
  a: CredentialData & { cooldowns: object[] },
  q: Limits,
  source: boolean,
  now = Date.now(),
): AccountRow {
  const s = credState(a, now);
  const all = q && "windows" in q ? q.windows : [];
  const windows = all.filter((w) => w.used !== null && !w.isFurther);
  const weekly = windows.find(isWeek) || windows.find(isAnyWeek);
  const left = windows.length ? Math.max(0, 100 - Math.max(...windows.map((w) => w.used!))) : null;
  const ready = s.lamp === "ok";
  return {
    state: s,
    plan: planName(a, q),
    why: why(a, q, source),
    left,
    resets: resetOf(windows),
    staleAt: s.state === "signIn" && windows.length && q && "at" in q ? q.at : null,
    next: (weekly && Date.parse(weekly.reset)) || Infinity,
    ready,
    low: ready && left !== null && left <= 100 - LOW_FROM,
    onCredits: left === 0 && servesOnCredits(ready, q),
  };
}
