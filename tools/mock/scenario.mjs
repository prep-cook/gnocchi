// `--scenario cases`: 43 accounts and eight provider key groups written by hand, so every state a
// page must draw is on screen at once and two runs show the same page. Times count from the
// server's start.
import { createHash } from "node:crypto";
import { countOf } from "./clientKeys.mjs";

const HOUR = 3_600_000;
const MIN = 60_000;

// provider, name, plan or "", state, session used %, weekly used %, traffic level, extras
const ACCOUNTS = [
  [
    "claude",
    "platform-engineering.shared-seat-07@subsidiary.long-company-name.example",
    "",
    "signIn",
    71,
    38,
    9,
  ],
  ["claude", "build-agents@studio.example", "", "limited", 100, 64, 14, { back: 1.7 * HOUR }],
  [
    "claude",
    "review@studio.example",
    "",
    "limited",
    43,
    100,
    6,
    { back: 52 * HOUR, note: "team seat" },
  ],
  ["claude", "maya.lindqvist@studio.example", "", "low", 93, 41, 18],
  ["claude", "oskar@studio.example", "", "ready", 62, 55, 16],
  [
    "claude",
    "night-jobs@studio.example",
    "",
    "ready",
    48,
    72,
    21,
    { note: "batch only, keep for the nightly run" },
  ],
  ["claude", "h.tanaka@workshop.example", "", "ready", 37, 29, 8],
  ["claude", "li.weiming@workshop.example", "", "ready", 22, 61, 11],
  ["claude", "pavel@workshop.example", "", "model", 55, 47, 7],
  ["claude", "sandbox-01@workshop.example", "", "ready", 8, 12, 2],
  ["claude", "sandbox-02@workshop.example", "", "fresh", null, null, 0],
  ["claude", "old-laptop@workshop.example", "", "disabled", null, null, 0, { note: "retired" }],
  [
    "codex",
    "ci-runner@studio.example",
    "team",
    "cooling",
    58,
    33,
    12,
    {
      back: 9 * MIN,
      http: 503,
      message:
        "upstream connect error or disconnect/reset before headers. reset reason: connection timeout",
    },
  ],
  ["codex", "dev-primary@studio.example", "pro", "low", 34, 91, 19],
  ["codex", "dev-backup@studio.example", "pro", "ready", 41, 57, 13],
  ["codex", "amelie@studio.example", "plus", "ready", 77, 45, 9],
  ["codex", "jonas.k@workshop.example", "plus", "limited", 100, 82, 10, { back: 3.4 * HOUR }],
  ["codex", "rin@workshop.example", "plus", "ready", 15, 20, 5],
  ["codex", "tomas@workshop.example", "plus", "ready", 29, 66, 8],
  ["codex", "contractor-a@partner.example", "plus", "signIn", 12, 9, 3],
  ["codex", "contractor-b@partner.example", "plus", "ready", 5, 18, 2],
  ["codex", "docs-bot@studio.example", "team", "ready", 51, 39, 7],
  ["codex", "spare-01@studio.example", "plus", "fresh", null, null, 0],
  ["codex", "spare-02@studio.example", "plus", "disabled", null, null, 0],
  [
    "gemini",
    "vision-tests@studio.example",
    "",
    "error",
    null,
    null,
    4,
    {
      message:
        "403 PERMISSION_DENIED: Gemini API has not been used in project 402117 before or it is disabled. Enable it, then retry.",
    },
  ],
  ["gemini", "gem-main@studio.example", "", "ready", null, null, 12],
  ["gemini", "gem-second@studio.example", "", "ready", null, null, 9],
  [
    "gemini",
    "gem-third@workshop.example",
    "",
    "cooling",
    null,
    null,
    6,
    { back: 26 * MIN, http: 429, message: "RESOURCE_EXHAUSTED" },
  ],
  ["gemini", "translate@workshop.example", "", "ready", null, null, 3],
  ["kimi", "kimi-long-context@studio.example", "", "ready", null, null, 6],
  ["kimi", "kimi-02@workshop.example", "", "ready", null, null, 4],
  ["kimi", "kimi-03@workshop.example", "", "disabled", null, null, 0],
  [
    "antigravity",
    "ag-research@studio.example",
    "",
    "unavailable",
    null,
    null,
    2,
    { message: "dial tcp: lookup daily-cloudcode.example: i/o timeout" },
  ],
  ["antigravity", "ag-main@studio.example", "", "ready", null, null, 7],
  ["antigravity", "ag-second@workshop.example", "", "ready", null, null, 5],
  ["devin", "devin-ops@studio.example", "", "low", 88, 52, 6],
  ["devin", "devin-qa@workshop.example", "", "ready", 24, 31, 3],
  ["xai", "grok-eval@studio.example", "", "ready", null, null, 4],
  [
    "xai",
    "grok-02@workshop.example",
    "",
    "cooling",
    null,
    null,
    3,
    { back: 4 * HOUR, http: 429, message: "" },
  ],
  ["vertex", "vertex-prod@studio-402117.example", "", "ready", null, null, 5],
  ["copilot", "octo-studio", "", "ready", null, null, 6],
  ["copilot", "octo-workshop", "", "signIn", null, null, 2],
  ["kimi-ai", "kimi-global@studio.example", "", "ready", null, null, 3],
];

const iso = (t) => new Date(t).toISOString();

function signals(provider, session, weekly, now) {
  if (session === null) return {};
  const sessionReset = now + 2.3 * HOUR;
  const weeklyReset = now + 76 * HOUR;
  if (provider === "codex")
    return {
      "x-codex-primary-used-percent": String(session),
      "x-codex-primary-window-minutes": "300",
      "x-codex-primary-reset-at": String(Math.floor(sessionReset / 1000)),
      "x-codex-secondary-used-percent": String(weekly),
      "x-codex-secondary-window-minutes": "10080",
      "x-codex-secondary-reset-at": String(Math.floor(weeklyReset / 1000)),
    };
  if (provider === "claude")
    return {
      "anthropic-ratelimit-unified-5h-utilization": String(session / 100),
      "anthropic-ratelimit-unified-5h-reset": String(Math.floor(sessionReset / 1000)),
      "anthropic-ratelimit-unified-7d-utilization": String(weekly / 100),
      "anthropic-ratelimit-unified-7d-reset": String(Math.floor(weeklyReset / 1000)),
    };
  return {
    daily_quota_remaining_percent: String(100 - session),
    daily_quota_reset_at: iso(sessionReset),
    weekly_quota_remaining_percent: String(100 - weekly),
    weekly_quota_reset_at: iso(weeklyReset),
  };
}

const STOPPED = new Set(["signIn", "limited", "cooling", "error", "unavailable", "disabled"]);

/** Twenty buckets, oldest first; an account that stopped serving has none in the last ones. */
function traffic(level, state, i) {
  return Array.from({ length: 20 }, (_, b) => {
    if (!level || (STOPPED.has(state) && b > 14)) return [0, 0];
    const wave = Math.round(level * (1 + 0.6 * Math.sin((b + i) / 2.4)) + ((b * 7 + i * 3) % 4));
    const failed = STOPPED.has(state) && b > 12 ? 2 : (b * 5 + i) % 17 === 0 ? 1 : 0;
    return [wave, failed];
  });
}

function stateOf(state, more, now) {
  const back = now + (more.back ?? 0);
  const wait = (reason, http) => ({
    scope: "credential",
    reason,
    retry_at: iso(back),
    remaining_seconds: Math.round((back - now) / 1000),
    http_status: http,
  });
  switch (state) {
    case "signIn":
      return {
        status: "error",
        unavailable: true,
        status_message: "401 unauthorized: refresh token was revoked",
      };
    case "error":
      return { status: "error", status_message: more.message };
    case "unavailable":
      return { status: "error", unavailable: true, status_message: more.message };
    case "disabled":
      return { status: "disabled", disabled: true };
    case "limited":
      return {
        status: "error",
        unavailable: true,
        next_retry_after: iso(back),
        status_message: "",
        cooldowns: [{ ...wait("credential_quota", 429), recover_at: iso(back) }],
      };
    case "cooling":
      return {
        status: "error",
        unavailable: true,
        next_retry_after: iso(back),
        status_message: more.message,
        cooldowns: [wait(more.http === 429 ? "quota" : "transient_error", more.http)],
      };
    case "model":
      return {
        cooldowns: [
          {
            ...wait("quota", 429),
            scope: "model",
            model_key: "claude-opus-4-1",
            retry_at: iso(now + HOUR),
            remaining_seconds: 3600,
          },
        ],
      };
    default:
      return {};
  }
}

export function scenarioAccounts(now, rows = ACCOUNTS) {
  return rows.map(([provider, email, plan, state, session, weekly, level, more = {}], i) => {
    const name = `${provider}-${email}.json`;
    const b = traffic(level, state, i);
    const observed = session === null ? {} : { observed_at: iso(now - (3 + (i % 9)) * MIN) };
    return {
      id: name,
      auth_index: (0x51f0c3a7b2 + i * 7919).toString(16).padStart(16, "0"),
      name,
      provider,
      label: "",
      status: "active",
      status_message: "",
      disabled: false,
      unavailable: false,
      runtime_only: false,
      source: "file",
      size: 2400 + i,
      _b: b,
      success: b.reduce((n, x) => n + x[0], 0) * 40,
      failed: b.reduce((n, x) => n + x[1], 0) * 12,
      quota: { ...observed, signals: signals(provider, session, weekly, now) },
      email,
      account_type: "oauth",
      account: email,
      updated_at: iso(now - (1 + i) * HOUR),
      last_refresh: iso(now - (1 + (i % 20)) * HOUR),
      path: `/var/lib/cooker/auth/${name}`,
      document_hash: createHash("sha256").update(name).digest("hex"),
      cooldowns: [],
      verification_url: null,
      ...(plan
        ? {
            id_token: {
              chatgpt_account_id: "00000000-0000-4000-8000-000000000000",
              plan_type: plan,
            },
          }
        : {}),
      ...(more.note ? { note: more.note } : {}),
      ...stateOf(state, more, now),
    };
  });
}

// family, group, each key's traffic level and state, extras
const KEY_GROUPS = [
  [
    "claude",
    "team",
    [
      [14, "ready"],
      [9, "ready"],
    ],
  ],
  ["claude", "spare", []],
  [
    "codex",
    "relay",
    [
      [11, "ready"],
      [8, "failing"],
    ],
    {
      "base-url": "https://relay.example.invalid/v1",
      // No catalog defines the second.
      models: [{ name: "gpt-5-codex" }, { name: "relay-private" }],
      prices: { multiplier: 0.3 },
    },
  ],
  [
    "codex",
    "relay-backup",
    [[5, "cooling"]],
    {
      "base-url": "https://backup.example.invalid/v1",
      "proxy-url": "http://relay:mock-password@proxy.example.invalid:8080",
    },
  ],
  // Both Gemini groups list their models, so no key serves the other models of AI Studio.
  ["gemini", "studio", [[7, "failing"]], { models: [{ name: "gemini-2.5-pro" }] }],
  ["gemini", "studio-flash", [[6, "ready"]], { models: [{ name: "gemini-2.5-flash" }] }],
  [
    "openai-compatibility",
    "openrouter",
    [[0, "ready"]],
    { "base-url": "https://openrouter.example.invalid/api/v1" },
  ],
  [
    "openai-compatibility",
    "lab",
    [[12, "errors"]],
    {
      "base-url": "https://lab.example.invalid/v1",
      models: [{ name: "lab-large" }, { name: "vendor/lab-mini-2026", alias: "lab-mini" }],
      prices: { models: [{ match: "lab-large", input: 0.5, output: 2 }] },
    },
  ],
  [
    "openai-compatibility",
    "night-batch",
    [[0, "ready"]],
    {
      "base-url": "https://batch.example.invalid/v1",
      models: [{ name: "batch-small" }],
      disabled: true,
    },
  ],
];

/** The config's `api-keys`: a group for every state that a usage report can show. */
export function scenarioKeyGroups() {
  const groups = {};
  for (const [family, name, keys, more = {}] of KEY_GROUPS)
    (groups[family] ??= []).push({
      name,
      ...more,
      keys: keys.map((_, i) => ({ "api-key": `sk-${name}-${i + 1}` })),
    });
  return groups;
}

const DAY = 86_400_000;
// name, the key's end, its limit, what is used of it, days to its expiry, off.
const CLIENT_KEYS = [
  ["Claude Code", "abcd", { tokens: 5_000_000, reset: "month" }, 1_200_000, 12],
  ["Codex CLI", "bcde", { tokens: 2_000_000, reset: "week" }, 1_840_000],
  ["CI pipeline", "cdef", { tokens: 1_000_000, reset: "never" }, 1_000_000, 80],
  ["Old laptop", "def0", undefined, 0, -3],
  ["Intern", "ef01", { tokens: 500_000, reset: "day" }, 120_000, 25, true],
  ["Design team", "0123", { usd: 10, reset: "month" }, 3.2, 45],
  ["", "f012"],
];

/** The client key that ends in `end`, as long as the keys the dashboard makes. */
export const clientKeyOf = (end) => `sk-mock-client-key-${end.padStart(32, "0123456789")}`;

/** What holds back the requests of the first key, the one that has all of it. */
const REQUEST_LIMITS = {
  models: ["claude-*", "gpt-5-codex"],
  "max-concurrent-requests": 4,
  "requests-per-minute": 60,
};

/** The config's client keys, one of each state, and the count of each that has a limit, by id. */
export function scenarioClientKeys(now) {
  const entries = CLIENT_KEYS.map(([name, end, limit, , days, disabled], i) => ({
    "@id": `key-${i + 1}`,
    key: clientKeyOf(end),
    ...(name && { "@description": name }),
    ...(limit && { limit }),
    ...(days && { "expires-at": new Date(now + days * DAY).toISOString() }),
    ...(disabled && { disabled }),
    ...(i === 0 && REQUEST_LIMITS),
  }));
  const counts = new Map(
    CLIENT_KEYS.flatMap(([, , limit, used], i) =>
      limit ? [[`key-${i + 1}`, { of: countOf(limit), used }]] : [],
    ),
  );
  return { entries, counts };
}

/** What holds a key back: two hours over its quota for one that cools, else nothing. */
export function scenarioKeyWaits(group, index, now) {
  const state = KEY_GROUPS.find(([, name]) => name === group)?.[2][index]?.[1];
  if (state !== "cooling") return [];
  const [retry_at, remaining_seconds] = [iso(now + 7_200_000), 7200];
  return [{ scope: "credential", reason: "quota", retry_at, remaining_seconds, http_status: 429 }];
}

/** A key's [succeeded, failed] per ten minutes, oldest first; undefined for one added since. */
export function scenarioKeyTraffic(group, index) {
  const [level, state] = KEY_GROUPS.find(([, name]) => name === group)?.[2][index] ?? [];
  if (level === undefined) return undefined;
  return Array.from({ length: 20 }, (_, b) => {
    const wave = level && Math.round(level * (1 + 0.5 * Math.sin((b + index) / 2.4)));
    if (state === "failing") return [Math.floor(wave * 0.3), Math.ceil(wave * 0.7)];
    return [wave, state === "errors" && b === 16 ? 1 : 0];
  });
}
