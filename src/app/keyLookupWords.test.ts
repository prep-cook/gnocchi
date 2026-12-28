import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeyUsage } from "../lib/api/keyUsage.ts";

Object.assign(globalThis, { location: { href: "http://cpa.test/management.html" } });
// Dynamic imports, so that the location is there before the API client reads it.
const { ApiError, ConnectionError } = await import("../lib/api/client.ts");
const { publicRoutes } = await import("../lib/api/routes.ts");
const { loadLocale, setLocale } = await import("../lib/i18n.ts");
const { lookupFailure, spokenResult, usageView } = await import("./keyLookupWords.ts");

const now = new Date(2026, 11, 27, 12).getTime();
const iso = (ms: number) => new Date(now + ms).toISOString();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const usage: KeyUsage = {
  state: "ready",
  tokens: { used: 1_240_000, limit: 5_000_000 },
  cost_usd: null,
  resets_at: new Date(2027, 0, 1).toISOString(),
  expires_at: iso(30 * DAY),
  accounts: [
    {
      provider: "claude",
      windows: [
        { seconds: 18_000, remaining_percent: 62, resets_at: iso(2 * HOUR) },
        { seconds: 604_800, remaining_percent: 38, resets_at: iso(3 * DAY) },
      ],
      observed_at: iso(-60_000),
    },
    {
      provider: "codex",
      windows: [{ seconds: 86_400, remaining_percent: 91, resets_at: iso(-HOUR) }],
      observed_at: iso(-3 * 60_000),
    },
  ],
};

test("the answer reads as what is left, its days and each provider's windows", () => {
  const view = usageView(usage, now);
  assert.equal(view.state?.look, "ready");
  assert.deepEqual(view.limit, {
    label: "Tokens left",
    left: 76,
    note: "3.76M of 5M tokens left",
    reset: "Jan 1, 2027",
  });
  assert.equal(view.expiry, "in 30 days");
  assert.match(view.accounts?.note ?? "", /3m ago/);
  const [claude, codex] = view.accounts?.providers ?? [];
  assert.equal(claude.name, "Claude");
  assert.deepEqual(
    claude.windows.map(({ label, left, note }) => [label, left, note]),
    [
      ["5-hour limit", 62, "Resets in 2h"],
      ["Weekly limit", 38, "Resets in 3d"],
    ],
  );
  assert.equal(codex.name, "Codex");
  assert.equal(codex.windows[0].label, "24h limit");
  // A reset that has passed is not announced.
  assert.equal(codex.windows[0].note, "");
  assert.equal(spokenResult(usage, now), "Usable · 3.76M of 5M tokens left");
});

test("a limit of money reads as what was used and what is left of it", () => {
  const cost_usd = { used: "3.200000000", limit: "10" };
  const paid: KeyUsage = { ...usage, tokens: null, cost_usd };
  assert.deepEqual(usageView(paid, now).limit, {
    label: "Amount left",
    left: 68,
    note: "$3.20 used, $6.80 of $10 left",
    reset: "Jan 1, 2027",
  });
  assert.equal(spokenResult(paid, now), "Usable · $3.20 used, $6.80 of $10 left");
  const passed = usageView({ ...paid, cost_usd: { used: "10.400000000", limit: "10" } }, now);
  assert.equal(passed.limit?.left, 0);
  assert.equal(passed.limit?.note, "$10.40 used, $0.00 of $10 left");
});

test("no limit, no expiry and no accounts leave their parts out", () => {
  const bare: KeyUsage = {
    state: "disabled",
    tokens: null,
    cost_usd: null,
    resets_at: null,
    expires_at: null,
  };
  const view = usageView(bare, now);
  assert.equal(view.limit, null);
  assert.equal(view.expiry, "Never");
  assert.equal(view.accounts, null);
  assert.equal(usageView({ ...bare, accounts: [] }, now).accounts, null);
  assert.equal(spokenResult(bare, now), "Off · This key has no limit.");
});

test("a limit that never resets says so, and a reached one has nothing left", () => {
  const tokens = { used: 12, limit: 10 };
  const view = usageView({ ...usage, state: "limit_reached", tokens, resets_at: null }, now);
  assert.equal(view.state?.look, "attention");
  assert.equal(view.limit?.left, 0);
  assert.equal(view.limit?.reset, "Never");
});

test("the approved Traditional Chinese wording", async () => {
  await loadLocale("zh-TW");
  setLocale("zh-TW");
  try {
    const view = usageView(usage, now);
    assert.equal(view.state?.word(), "可用");
    assert.equal(view.limit?.note, "剩 3.76M，共 5M");
    assert.equal(view.limit?.reset, "2027年1月1日");
    assert.equal(view.expiry, "30 天後");
    assert.match(view.accounts?.note ?? "", /^所有金鑰共用，僅供參考。3 分鐘前更新。$/);
    const [claude] = view.accounts?.providers ?? [];
    assert.deepEqual(
      claude.windows.map(({ label }) => label),
      ["5 小時額度", "每週額度"],
    );
  } finally {
    setLocale("en");
  }
});

test("each failure says what happened", () => {
  const refused = (status: number, retryAfter?: number) =>
    new ApiError(`HTTP ${status}`, status, "", publicRoutes.keyUsage, { retryAfter });
  assert.equal(lookupFailure(refused(401)), "Wrong key.");
  assert.equal(lookupFailure(refused(404)), "This server has no API keys.");
  assert.equal(lookupFailure(refused(429, 42)), "Too many tries. Try again in 42s.");
  assert.equal(lookupFailure(refused(429)), "Too many tries. Try again later.");
  assert.equal(lookupFailure(refused(502)), "HTTP 502");
  assert.match(lookupFailure(new ConnectionError("unreachable")), /^The server did not answer\./);
  assert.match(lookupFailure(new ConnectionError("timeout")), /within 30 seconds/);
});
