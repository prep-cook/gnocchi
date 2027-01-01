import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { ReportedBucket } from "./api/credentials.ts";
import { quotaWindows, reportedWindows, signalWindows } from "./quotaWindows.ts";

test("quota is percent used, not remaining; unknown payloads stay empty", () => {
  assert.deepEqual(quotaWindows("claude", { five_hour: { utilization: 37, resets_at: "later" }, seven_day: null }), [
    { label: { name: "session" }, used: 37, reset: "later" },
  ]);
  assert.equal(quotaWindows("codex", { rate_limit: { primary_window: { used_percent: 24, reset_at: 1000 } } })[0].used, 24);
  // Codex windows are named by their length; without one, by their slot.
  assert.deepEqual(
    quotaWindows("codex", {
      rate_limit: {
        primary_window: { used_percent: 61, limit_window_seconds: 18000, reset_at: 1790000000 },
        secondary_window: { used_percent: 18, limit_window_seconds: 604800, reset_at: 1790500000 },
      },
    }).map((w) => [w.label, w.used, w.reset]),
    [
      [{ name: "fiveHourLimit" }, 61, "2026-09-21T14:13:20.000Z"],
      [{ name: "weeklyLimit" }, 18, "2026-09-27T09:06:40.000Z"],
    ],
  );
  assert.deepEqual(quotaWindows("codex", { rate_limit: { secondary_window: { used_percent: 3 } } })[0].label, { name: "secondaryLimit" });
  assert.deepEqual(quotaWindows("codex", {}), []);
});

const answer = (display_name: string, ...buckets: Partial<ReportedBucket>[]) => ({
  groups: [{ display_name, buckets: buckets.map((b) => ({ description: "", ...b })) }],
});

test("Antigravity: each group's limits by their length, as the server read them", () => {
  const reset_time = "2027-01-06T09:10:24Z";
  const gemini = answer("Gemini Models", { id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.9738624, reset_time });
  const group = { name: "geminiModels" };
  assert.deepEqual(reportedWindows("antigravity", gemini), [{ label: { name: "weeklyLimit" }, used: 2.6, reset: reset_time, group }]);
  const others = answer("Claude and GPT models", { name: "Five Hour Limit", window: "five_hour", remaining_fraction: 0.4 }, { name: "Images", window: "weekly" });
  assert.deepEqual(reportedWindows("antigravity", others), [
    { label: { name: "fiveHourLimit" }, used: 60, reset: "", group: { name: "claudeGptModels" } },
    // Its name is not its length, and no number came.
    { label: { text: "Images" }, used: null, reset: "", group: { name: "claudeGptModels" } },
  ]);
  assert.equal(reportedWindows("antigravity", answer("Other models", { window: "weekly" }))[0].group, "Other models");
});

test("xAI: the week, and the month with its money", () => {
  const reset_time = "2027-01-08T08:03:27.855+00:00";
  const week = { id: "credits", window: "weekly", remaining_fraction: 0.97, reset_time };
  const weekly = { label: { name: "weeklyLimit" }, used: 3, reset: reset_time };
  assert.deepEqual(reportedWindows("xai", answer("", week)), [weekly]);
  const month = { id: "spend", window: "monthly", remaining_fraction: 0.725, spent: 41.25, limit: 150, currency: "USD" };
  assert.deepEqual(reportedWindows("xai", answer("", week, month)), [
    weekly,
    { label: { name: "monthlyLimit" }, used: 27.5, reset: "", extra: { spent: { amount: 41.25, currency: "USD" }, limit: { amount: 150, currency: "USD" } } },
  ]);
});

test("Kimi: each limit under the provider's own name", () => {
  const limits = answer("", { id: "5h_window", name: "5h window", window: "5h_window", remaining_fraction: 0.25 }, { id: "weekly", name: "weekly", window: "weekly", remaining_fraction: 1 });
  const windows = [
    { label: { text: "5h window" }, used: 75, reset: "" },
    { label: { text: "weekly" }, used: 0, reset: "" },
  ];
  for (const p of ["kimi", "kimi-ai"]) assert.deepEqual(reportedWindows(p, limits), windows);
});

test("Claude usage: the limits list, as Claude Code titles it", () => {
  // limits[] wins outright: legacy fields alongside it are ignored, rows keep the server's
  // order within each group, a null percentage is dropped, and kinds decide the title.
  const withLimits = {
    limits: [
      { kind: "weekly_all", group: "weekly", percent: 31, resets_at: "2026-07-28T10:00:00+00:00", scope: null, is_active: false },
      { kind: "session", group: "session", percent: 44, resets_at: "2026-07-27T10:00:00+00:00", scope: null, is_active: true },
      { kind: "weekly_scoped", group: "weekly", percent: 64, resets_at: "2026-07-28T10:00:00+00:00", scope: { model: { id: null, display_name: "Fable" } }, is_active: true },
      { kind: "weekly_scoped", group: "weekly", percent: null, resets_at: null, scope: { model: { id: null, display_name: "Opus" } }, is_active: false },
      { kind: "session", group: "session", percent: 7, resets_at: null, scope: null, label: "Current week (all models)" },
    ],
    five_hour: { utilization: 99, resets_at: null },
    seven_day_opus: { utilization: 88, resets_at: null },
    iguana_necktie: { utilization: 64, resets_at: null },
    extra_usage: { is_enabled: true, monthly_limit: 10000, used_credits: 1250, utilization: 12.5, currency: "USD" },
  };
  assert.deepEqual(quotaWindows("claude", withLimits), [
    { label: { name: "weekAll" }, used: 31, reset: "2026-07-28T10:00:00+00:00" },
    { label: { name: "weekModel", model: "Fable" }, used: 64, reset: "2026-07-28T10:00:00+00:00" },
    { label: { name: "session" }, used: 44, reset: "2026-07-27T10:00:00+00:00" },
    { label: { name: "session" }, used: 7, reset: "" },
    { label: { name: "extraUsage" }, used: 12.5, reset: "", extra: { spent: { amount: 12.5, currency: "USD" }, limit: { amount: 100, currency: "USD" } } },
  ]);
});

test("Claude usage: legacy buckets when there is no limits list", () => {
  assert.deepEqual(
    quotaWindows("claude", {
      five_hour: { utilization: 12.0, resets_at: "2026-05-03T06:50Z" },
      seven_day: { utilization: 70.0, resets_at: "2026-05-04T00:00Z" },
      seven_day_sonnet: { utilization: 38.0, resets_at: "2026-05-04T00:00Z" },
      seven_day_opus: { utilization: 0, resets_at: "2026-05-04T00:00Z" },
      cinder_cove: { utilization: 5, resets_at: null },
      extra_usage: { is_enabled: true, monthly_limit: null, used_credits: 300, utilization: null, currency: "USD" },
    }),
    [
      { label: { name: "session" }, used: 12, reset: "2026-05-03T06:50Z" },
      { label: { name: "weekAll" }, used: 70, reset: "2026-05-04T00:00Z" },
      { label: { name: "weekModel", model: "Sonnet" }, used: 38, reset: "2026-05-04T00:00Z" },
      // A real 0 is a real 0%; only null is hidden.
      { label: { name: "weekModel", model: "Opus" }, used: 0, reset: "2026-05-04T00:00Z" },
      { label: { name: "otherLimit" }, used: 5, reset: "" },
      { label: { name: "extraUsage" }, used: null, reset: "", extra: { spent: { amount: 3, currency: "USD" }, limit: null } },
    ],
  );
});

test("Claude usage: placeholders and skipped buckets never show, null is never 0%", () => {
  const placeholders = {
    five_hour: { utilization: 23.0, resets_at: "2026-05-03T06:50Z" },
    seven_day: { utilization: null, resets_at: null },
    seven_day_sonnet: null,
    seven_day_opus: null,
    seven_day_omelette: { utilization: 100.0, resets_at: "2026-05-04T00:00Z" },
    seven_day_oauth_apps: { utilization: 3, resets_at: null },
    seven_day_cowork: { utilization: 9, resets_at: null },
    tangelo: null,
    iguana_necktie: { utilization: 0, resets_at: null },
    omelette_promotional: null,
    cinder_cove: null,
    extra_usage: { is_enabled: false, monthly_limit: 5000, used_credits: 100, utilization: 2 },
  };
  assert.deepEqual(quotaWindows("claude", placeholders), [{ label: { name: "session" }, used: 23, reset: "2026-05-03T06:50Z" }]);
  assert.deepEqual(quotaWindows("claude", { tangelo: null, iguana_necktie: null, omelette_promotional: null, limits: [] }), []);
});

test("Codex's limits of single features stand under their names, beside the main ones", () => {
  const limit = (used_percent: number) => ({
    allowed: true,
    primary_window: { used_percent, limit_window_seconds: 604_800 },
    secondary_window: null,
  });
  const windows = quotaWindows("codex", {
    rate_limit: limit(10),
    code_review_rate_limit: limit(20),
    additional_rate_limits: [
      { limit_name: "mini", metered_feature: "codex_mini", rate_limit: limit(30) },
      { metered_feature: "codex_other", rate_limit: limit(40) },
      { rate_limit: limit(50) },
      { limit_name: "empty", rate_limit: null },
      null,
    ],
  });
  assert.deepEqual(
    windows.map((w) => [w.group, w.used, w.isFurther]),
    [
      [undefined, 10, undefined],
      [{ name: "codeReview" }, 20, true],
      ["mini", 30, true],
      ["codex_other", 40, true],
    ],
  );
  const foreign = { rate_limit: limit(10), code_review_rate_limit: "no", additional_rate_limits: {} };
  assert.equal(quotaWindows("codex", foreign).length, 1);
});

test("passive limits from Codex headers and Devin quota", () => {
  const observed = "2026-10-02T12:00:00Z";
  const codex = signalWindows("codex", {
    observed_at: observed,
    signals: {
      "X-Codex-Primary-Used-Percent": "42.5",
      "X-Codex-Primary-Window-Minutes": "300",
      "X-Codex-Primary-Reset-At": String(Date.parse("2026-10-02T14:00:00Z") / 1000),
      "x-codex-secondary-used-percent": "7",
      "x-codex-secondary-window-minutes": "10080",
      "x-codex-secondary-reset-after-seconds": "3600",
      "x-codex-code-review-primary-used-percent": "99",
    },
  });
  assert.deepEqual(codex, [
    { label: { name: "fiveHourLimit" }, slot: "primaryLimit", used: 42.5, reset: "2026-10-02T14:00:00.000Z" },
    // Relative resets count from when the server observed them, not from now.
    { label: { name: "weeklyLimit" }, slot: "secondaryLimit", used: 7, reset: "2026-10-02T13:00:00.000Z" },
  ]);
  assert.deepEqual(signalWindows("codex", { signals: { "x-codex-primary-window-minutes": "300" } }), []);
  assert.deepEqual(
    signalWindows("devin", { signals: { daily_quota_remaining_percent: "87%", weekly_quota_remaining_percent: "100%", daily_quota_reset_at: "2026-10-03T00:00:00Z" } }),
    [
      { label: { name: "daily" }, used: 13, reset: "2026-10-03T00:00:00Z" },
      { label: { name: "weekly" }, used: 0, reset: "" },
    ],
  );
  assert.deepEqual(signalWindows("claude", { signals: { "x-codex-primary-used-percent": "5" } }), []);
  // Claude's unified headers, as recorded: fractions of 1 and Unix-second resets.
  const claude = {
    signals: {
      "Anthropic-Ratelimit-Unified-5h-Utilization": "0.07",
      "Anthropic-Ratelimit-Unified-5h-Reset": String(Date.parse("2026-10-02T15:00:00Z") / 1000),
      "anthropic-ratelimit-unified-7d-utilization": "0.634",
      "anthropic-ratelimit-unified-7d-reset": String(Date.parse("2026-10-06T09:00:00Z") / 1000),
      "anthropic-ratelimit-unified-overage-utilization": "0.25",
      "anthropic-ratelimit-unified-overage-status": "allowed",
      "anthropic-ratelimit-unified-representative-claim": "five_hour",
    },
  };
  assert.deepEqual(signalWindows("claude", claude), [
    { label: { name: "session" }, used: 7, reset: "2026-10-02T15:00:00.000Z" },
    { label: { name: "weekAll" }, used: 63.4, reset: "2026-10-06T09:00:00.000Z" },
    { label: { name: "extraUsage" }, used: 25, reset: "" },
  ]);
  const off = { signals: { "anthropic-ratelimit-unified-overage-utilization": "0", "anthropic-ratelimit-unified-overage-disabled-reason": "org_level_disabled" } };
  assert.deepEqual(signalWindows("claude", off), []);
  // Malformed headers are not readings: no partial parse, no infinity, no thrown RangeError.
  const bad = (u: string, r: string) => signalWindows("claude", { signals: { "anthropic-ratelimit-unified-5h-utilization": u, "anthropic-ratelimit-unified-5h-reset": r } });
  assert.deepEqual(bad("0.5junk", "1793474400"), []);
  assert.deepEqual(bad("Infinity", "1793474400"), []);
  assert.deepEqual(bad("", "1793474400"), []);
  assert.deepEqual(bad(" ", "1793474400"), []);
  assert.deepEqual(bad("0.3", "Infinity"), [{ label: { name: "session" }, used: 30, reset: "" }]);
  assert.deepEqual(bad("0.3", "1e300"), [{ label: { name: "session" }, used: 30, reset: "" }]);
  assert.deepEqual(bad("0.3", "17934744junk"), [{ label: { name: "session" }, used: 30, reset: "" }]);
});

test("a reset time no date can hold is unknown, from every source", () => {
  const far = 1e20;
  const resets = (windows: { reset: string }[]) => windows.map((w) => w.reset);
  const codex = {
    primary_window: { used_percent: 1, reset_at: far },
    secondary_window: { used_percent: 1, reset_after_seconds: far },
  };
  assert.deepEqual(resets(quotaWindows("codex", { rate_limit: codex })), ["", ""]);
  const signals = {
    "x-codex-primary-used-percent": "1",
    "x-codex-primary-reset-at": String(far),
    "x-codex-secondary-used-percent": "1",
    "x-codex-secondary-reset-after-seconds": String(far),
  };
  const observed = { observed_at: "2026-01-01T00:00:00Z", signals };
  assert.deepEqual(resets(signalWindows("codex", observed)), ["", ""]);
  const claude = {
    "anthropic-ratelimit-unified-5h-utilization": "0.5",
    "anthropic-ratelimit-unified-5h-reset": String(far),
  };
  assert.deepEqual(resets(signalWindows("claude", { signals: claude })), [""]);
});
