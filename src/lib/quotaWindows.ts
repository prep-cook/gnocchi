import { dataOf, listOf, textOf } from "./accountUsage.ts";
import type { ReportedBucket, ReportedQuota } from "./api/credentials.ts";
import type { Data } from "./json.ts";

type CodexLimit = {
  used_percent?: unknown;
  limit_window_seconds?: unknown;
  reset_at?: number;
  reset_after_seconds?: unknown;
};
type ClaudeLimit = {
  group?: unknown;
  percent?: unknown;
  scope?: { model?: { display_name?: string } } | null;
  kind?: string;
  resets_at?: string | null;
};
type ClaudeBucket = { utilization?: unknown; resets_at?: string | null };
type QuotaPayload = Data & {
  rate_limit?: Data;
  rateLimit?: Data;
  limits?: ClaudeLimit[];
  extra_usage?: {
    is_enabled?: boolean;
    used_credits?: unknown;
    decimal_places?: number;
    currency?: string;
    monthly_limit?: unknown;
    utilization?: unknown;
  };
};
type QuotaObservation = { observed_at?: string; signals?: Record<string, string> };

/**
 * A window's title. Built-in ones are names the dashboard translates, titled as the provider's
 * own CLI titles them; any other limit has the provider's own text.
 */
export type WindowLabel =
  | {
      name:
        | "session"
        | "weekAll"
        | "otherLimit"
        | "extraUsage"
        | "fiveHourLimit"
        | "weeklyLimit"
        | "monthlyLimit"
        | "primaryLimit"
        | "secondaryLimit"
        | "daily"
        | "weekly";
    }
  | { name: "weekModel"; model: string }
  | { name: "lengthLimit"; seconds: number }
  | { text: string };

type Money = { amount: number; currency: string };

/**
 * One usage window. `used` is percent used, or null when the provider gives no number, or when the
 * limit has no ceiling (an uncapped extra-usage budget) and only `extra` applies: Claude's
 * extra-usage spend and its monthly limit, null when there is none.
 */
export type Window = {
  label: WindowLabel;
  /** What it is a limit of, where that is not the whole account; text is the provider's own name. */
  group?: string | { name: "codeReview" | "geminiModels" | "claudeGptModels" };
  /** Beside the account's main limits: the account's row and state leave it out. */
  isFurther?: boolean;
  used: number | null;
  reset: string;
  extra?: { spent: Money; limit: Money | null };
  /** Which of Codex's two windows it is; its title says so only where the length is unknown. */
  slot?: Slot;
};
type Slot = "primaryLimit" | "secondaryLimit";
const clamp = (n: number) => Math.round(Math.max(0, Math.min(100, n)) * 10) / 10;
/** A reset time as a window carries it; "", for unknown, when no date can hold `ms`. */
const isoAt = (ms: number) => {
  const at = new Date(ms);
  return Number.isNaN(at.getTime()) ? "" : at.toISOString();
};
function codexWindows(limits: Data = {}): Window[] {
  const out: Window[] = [];
  for (const [k, v] of Object.entries(limits as Record<string, CodexLimit>)) {
    const slot = k === "primary_window" ? "primaryLimit" : "secondaryLimit";
    if (v && typeof v.used_percent === "number")
      out.push({
        label: windowByLength(Number(v.limit_window_seconds), slot),
        slot,
        used: clamp(v.used_percent),
        reset: v.reset_at
          ? isoAt(v.reset_at * 1000)
          : Number(v.reset_after_seconds) >= 0 && v.reset_after_seconds !== undefined
            ? isoAt(Date.now() + Number(v.reset_after_seconds) * 1000)
            : "",
      });
  }
  return out;
}

/** Codex's limits of single features, each under its name. */
function furtherWindows(payload: Data): Window[] {
  const groups: [NonNullable<Window["group"]>, unknown][] = [
    [{ name: "codeReview" }, payload.code_review_rate_limit],
  ];
  for (const each of listOf(payload.additional_rate_limits)) {
    const { limit_name, metered_feature, rate_limit } = dataOf(each) ?? {};
    groups.push([textOf(limit_name) || textOf(metered_feature), rate_limit]);
  }
  return groups.flatMap(([group, limits]) =>
    group ? codexWindows(dataOf(limits)).map((w) => ({ ...w, group, isFurther: true })) : [],
  );
}

/** The usage that a check of a Claude or Codex account reads. */
export function quotaWindows(p: "claude" | "codex", payload: QuotaPayload): Window[] {
  if (p === "claude") return claudeWindows(payload);
  return [
    ...codexWindows(payload.rate_limit || payload.rateLimit || {}),
    ...furtherWindows(payload),
  ];
}

// The providers name these in English whatever the page's language, so the page has its own words.
const lengths = new Map<string, WindowLabel>([
  ["five_hour", { name: "fiveHourLimit" }],
  ["daily", { name: "daily" }],
  ["weekly", { name: "weeklyLimit" }],
  ["monthly", { name: "monthlyLimit" }],
]);
/** A name that says the length alone, or nothing. Any other tells apart windows of one length. */
const LENGTH_ONLY =
  /^((5|five)[- ]hour|daily|weekly|monthly|(7|seven)[- ]day)?( ?limit)?( remaining)?$/i;
const groupNames = new Map<string, Window["group"]>([
  ["gemini models", { name: "geminiModels" }],
  ["claude and gpt models", { name: "claudeGptModels" }],
]);

function reportedLabel(p: string, { id = "", name = "", window = "" }: ReportedBucket) {
  // Kimi's limits keep its own names, whatever their length.
  const known = !p.startsWith("kimi") && LENGTH_ONLY.test(name) && lengths.get(window);
  return known || { text: name || window || id };
}

function moneyOf({ spent, limit, currency }: ReportedBucket): Window["extra"] {
  if (spent === undefined || limit === undefined || !currency) return undefined;
  return { spent: { amount: spent, currency }, limit: { amount: limit, currency } };
}

/** The limits that the server read from the provider. */
export function reportedWindows(p: string, { groups }: Pick<ReportedQuota, "groups">): Window[] {
  return groups.flatMap(({ display_name, buckets }) => {
    const group = groupNames.get(display_name.toLowerCase()) ?? display_name;
    return buckets.map((bucket) => {
      const { remaining_fraction: left, reset_time: reset = "" } = bucket;
      const used = left === undefined ? null : clamp(100 - left * 100);
      const extra = moneyOf(bucket);
      const label = reportedLabel(p, bucket);
      return { label, used, reset, ...(group && { group }), ...(extra && { extra }) };
    });
  });
}

const percent = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? clamp(v) : null);
/**
 * Claude's legacy buckets, titled as Claude Code's /usage titles them. Anthropic also sends
 * placeholders and buckets Claude Code never shows (iguana_necktie, tangelo,
 * omelette_promotional, seven_day_omelette, seven_day_cowork, seven_day_oauth_apps); they
 * are skipped. cinder_cove has no known title and shows as "Other limit" when set.
 */
const claudeBuckets: [string, WindowLabel][] = [
  ["five_hour", { name: "session" }],
  ["seven_day", { name: "weekAll" }],
  ["seven_day_sonnet", { name: "weekModel", model: "Sonnet" }],
  ["seven_day_opus", { name: "weekModel", model: "Opus" }],
  ["cinder_cove", { name: "otherLimit" }],
];
const money = (minor: number, places: number, currency: string): Money => ({
  amount: minor / 10 ** places,
  currency,
});

/**
 * Anthropic's /api/oauth/usage, rendered the way Claude Code's /usage renders it. When the
 * `limits` list is present it is the only source: rows are classified by `kind` (never by
 * label) and grouped by `group` in the server's order. Without it the legacy buckets apply.
 * Percentages are percent used, 0 to 100; null means the limit does not apply and is left
 * out, never shown as 0%. Extra usage is in cents and shows only when enabled.
 */
function claudeWindows(payload: QuotaPayload): Window[] {
  const out: Window[] = [];
  const limits: ClaudeLimit[] = Array.isArray(payload.limits) ? payload.limits : [];
  if (limits.length) {
    const groups: string[] = [];
    for (const l of limits) if (!groups.includes(String(l?.group))) groups.push(String(l?.group));
    for (const g of groups)
      for (const l of limits) {
        const used = percent(l?.percent);
        if (String(l?.group) !== g || used === null) continue;
        const model = l.scope?.model?.display_name;
        const label: WindowLabel | null =
          l.kind === "session"
            ? { name: "session" }
            : l.kind === "weekly_all"
              ? { name: "weekAll" }
              : l.kind === "weekly_scoped" && model
                ? { name: "weekModel", model: String(model) }
                : null;
        if (label) out.push({ label, used, reset: l.resets_at || "" });
      }
  } else
    for (const [key, label] of claudeBuckets) {
      const used = percent((payload[key] as ClaudeBucket | undefined)?.utilization);
      if (used !== null)
        out.push({ label, used, reset: (payload[key] as ClaudeBucket).resets_at || "" });
    }
  const extra = payload.extra_usage;
  if (extra?.is_enabled === true && typeof extra.used_credits === "number") {
    const places = extra.decimal_places ?? 2;
    const cur = extra.currency || "USD";
    const cap = typeof extra.monthly_limit === "number" ? extra.monthly_limit : null;
    const spent = money(extra.used_credits, places, cur);
    const used =
      cap === null
        ? null
        : (percent(extra.utilization) ?? (cap > 0 ? clamp((extra.used_credits / cap) * 100) : 0));
    out.push({
      label: { name: "extraUsage" },
      used,
      reset: "",
      extra: { spent, limit: cap === null ? null : money(cap, places, cur) },
    });
  }
  return out;
}

/** A window by its length, as the Codex CLI names them; `fallback` where no length is known. */
export const windowByLength = (seconds: number, fallback: Slot = "primaryLimit"): WindowLabel =>
  seconds === 18_000
    ? { name: "fiveHourLimit" }
    : seconds === 604_800
      ? { name: "weeklyLimit" }
      : seconds > 0
        ? { name: "lengthLimit", seconds }
        : { name: fallback };

/**
 * Limits the server observed passively, without asking the provider: Codex rate-limit
 * headers (x-codex-primary-*, x-codex-secondary-*), Claude's anthropic-ratelimit-unified-*
 * headers and Devin's daily and weekly quota.
 */
export function signalWindows(p: string, quota: QuotaObservation | undefined): Window[] {
  const sig: Record<string, string> = {};
  for (const [k, v] of Object.entries<string>(quota?.signals || {})) sig[k.toLowerCase()] = v;
  const at = Date.parse(quota?.observed_at as string) || 0;
  const out: Window[] = [];
  if (p === "codex")
    for (const w of ["primary", "secondary"]) {
      const g = (k: string) => sig[`x-codex-${w}-${k}`];
      const used = parseFloat(g("used-percent")),
        minutes = Number(g("window-minutes"));
      if (Number.isNaN(used)) continue;
      const resetAt = Number(g("reset-at")),
        after = Number(g("reset-after-seconds"));
      const slot = w === "primary" ? "primaryLimit" : "secondaryLimit";
      out.push({
        label: windowByLength(minutes * 60, slot),
        slot,
        used: clamp(used),
        reset:
          resetAt > 0 ? isoAt(resetAt * 1000) : after >= 0 && at ? isoAt(at + after * 1000) : "",
      });
    }
  else if (p === "claude")
    // Claude's anthropic-ratelimit-unified-* headers: utilization is a 0 to 1 fraction and
    // reset is Unix seconds. Labels match claudeWindows, so either source looks the same.
    for (const [w, name] of [
      ["5h", "session"],
      ["7d", "weekAll"],
      ["overage", "extraUsage"],
    ] as const) {
      // Only fully numeric, finite values count: "0.5junk" and "Infinity" are not readings.
      const source = `anthropic-ratelimit-unified-${w}-`,
        num = (k: string) => (sig[source + k]?.trim() ? Number(sig[source + k]) : NaN),
        used = num("utilization"),
        reset = num("reset");
      if (!Number.isFinite(used) || sig[source + "disabled-reason"]) continue;
      out.push({
        label: { name },
        used: clamp(used * 100),
        reset: reset > 0 ? isoAt(reset * 1000) : "",
      });
    }
  else if (p === "devin")
    for (const w of ["daily", "weekly"]) {
      const left = parseFloat(sig[`${w}_quota_remaining_percent`]);
      if (!Number.isNaN(left))
        out.push({
          label: { name: w === "daily" ? "daily" : "weekly" },
          used: clamp(100 - left),
          reset: sig[`${w}_quota_reset_at`] || "",
        });
    }
  return out;
}
