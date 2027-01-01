import { strict as assert } from "node:assert";
import { test } from "node:test";
import { required } from "./api/credential.testSupport.ts";
import { accountRow, buckets, coolingModels, credName, credState, label, planName, recentMinutes, sumBuckets, upstreamMessage, verifyLink, type Limits } from "./credentials.ts";
import type { Window, WindowLabel } from "./quotaWindows.ts";

const now = Date.parse("2026-10-02T12:00:00Z");
const at = (ms: number) => new Date(now + ms).toISOString();

test("credential state: disabled wins, only live cooldowns count, model cooldowns do not block", () => {
  const cooling = [{ scope: "credential", reason: "quota", retry_at: at(4 * 60_000) }];
  assert.equal(credState({ disabled: true, status: "disabled", cooldowns: cooling }, now).state, "disabled");
  assert.deepEqual(credState({ status: "active", cooldowns: cooling }, now), { lamp: "warn", state: "cooling", detail: "", until: now + 4 * 60_000 });
  // An expired retry time is history, not state.
  assert.equal(credState({ status: "active", cooldowns: [{ scope: "credential", retry_at: at(-1000) }] }, now).state, "ready");
  const model = credState({ status: "active", cooldowns: [{ scope: "model", model_key: "x", retry_at: at(60_000) }] }, now);
  assert.deepEqual([model.lamp, model.state, model.modelsCooling], ["ok", "ready", 1]);
  // Unavailable with a retry time is a cooldown; without one it is a failure.
  const unavailable = credState({ ...required, status: "error", unavailable: true, next_retry_after: at(90_000) }, now);
  assert.deepEqual([unavailable.state, unavailable.until], ["cooling", now + 90_000]);
  assert.equal(credState({ ...required, status: "error", unavailable: true }, now).lamp, "bad");
  assert.equal(credState({ ...required, status: "error", status_message: "bad token" }, now).detail, "bad token");
  // A cut stated reset: limited until it, next check at retry_at (or on the next request, when due).
  const cut = credState(
    { status: "active", cooldowns: [{ scope: "credential", retry_at: at(30 * 60_000), recover_at: at(6 * 86_400_000) }] },
    now,
  );
  assert.deepEqual([cut.state, cut.until, cut.nextCheck], ["limited", now + 6 * 86_400_000, now + 30 * 60_000]);
  const due = credState({ status: "active", cooldowns: [{ scope: "credential", retry_at: at(-1000), recover_at: at(86_400_000) }] }, now);
  assert.deepEqual([due.state, due.nextCheck, due.lamp], ["limited", null, "warn"]);
  assert.deepEqual(credState({ ...required, status: "pending" }, now), { lamp: "off", state: "other", status: "pending", detail: "", modelsCooling: 0 });
});

test("traffic buckets: absent history stays absent; sums align to the newest bucket", () => {
  assert.equal(sumBuckets([null, null]), null);
  const a = buckets({ recent_requests: [{ success: 1 }, { success: 2, failed: 1 }, { success: 3 }] });
  const b = buckets({ recent_requests: [{ success: 10 }, { failed: 20 }] });
  assert.deepEqual(a, { total: [1, 3, 3], failed: [0, 1, 0] });
  assert.deepEqual(sumBuckets([a, null, b]), { total: [1, 13, 23], failed: [0, 1, 20] });
});

test("expired sign-ins ask for a new sign-in; other errors stay errors", () => {
  assert.equal(credState({ ...required, status: "error", status_message: "refresh token was revoked" }, now).state, "signIn");
  assert.equal(credState({ ...required, status: "error", status_message: "upstream returned 401" }, now).state, "signIn");
  assert.equal(credState({ ...required, status: "error", status_message: "context window 4010 tokens over" }, now).state, "error");
  assert.equal(credState({ ...required, unavailable: true, status_message: "upstream 503" }, now).state, "unavailable");
});

test("an account to verify says so before any cooldown, and its link leads only to Google", () => {
  const link = "https://accounts.google.com/signin/continue?plt=1";
  const cooldowns = [{ scope: "credential", retry_at: at(60_000) }];
  const asked = { ...required, status: "error", status_message: "403", cooldowns, verification_url: link };
  assert.deepEqual(credState(asked, now), { lamp: "bad", state: "verify", detail: "403" });
  assert.equal(verifyLink(asked), link);
  // Each of these is dealt with first.
  assert.equal(credState({ ...asked, disabled: true, status_message: "" }, now).state, "disabled");
  assert.equal(credState({ ...asked, cooldowns: [], status_message: "401 unauthorized" }, now).state, "signIn");
  for (const verification_url of [null, "https://accounts.google.com.example/", "https://accounts.google.com@example.com/", "http://accounts.google.com/", "javascript:alert(1)"]) {
    assert.equal(verifyLink({ verification_url }), undefined);
    assert.equal(credState({ ...asked, verification_url }, now).state, "cooling");
  }
});

test("account rows: honest unknowns, low, what is left and weekly order", () => {
  const w = (label: WindowLabel, used: number, inMs = 3_600_000) => ({ label, used, reset: at(inMs) });
  const session = { name: "session" } as const;
  const checked = (windows: Window[]) => ({ windows, at: now });
  const row = (a: object, q: Limits = null, source = true) => accountRow({ ...required, status: "active", ...a }, q, source, now);

  // Unknown quota says why and is never a number.
  assert.deepEqual([row({}).why, row({}).left], ["notChecked", null]);
  assert.equal(row({}, { error: { reason: "status", status: 500 } }).why, "readFailed");
  assert.equal(row({}, null, false).why, "noSource");
  assert.equal(row({ disabled: true }, { error: { reason: "failed", code: "", detail: "x" } }).why, "notChecked");
  assert.equal(row({}, checked([])).why, "noWindows");
  assert.equal(row({}, checked([{ label: session, used: null, reset: "" }])).why, "notReported");

  // The all-models week wins over a scoped one listed first; it orders the rows.
  const claude = row({}, checked([w({ name: "weekModel", model: "Opus" }, 90, 86_400_000), w(session, 20), w({ name: "weekAll" }, 48, 2 * 86_400_000)]));
  assert.equal(claude.next, now + 2 * 86_400_000);
  assert.equal(row({}, checked([w(session, 20)])).next, Infinity);
  // A Codex window of another length is weekly when it is about a week long; so is a Kimi one.
  const week = row({}, checked([w({ name: "lengthLimit", seconds: 7 * 86_400 + 3600 }, 12)]));
  assert.equal(week.next, now + 3_600_000);
  const kimi = row({}, checked([w({ text: "Pro · 5h" }, 90, 60_000), w({ text: "Pro · 7d" }, 30), w({ text: "Pro · monthly" }, 95, 60_000)]));
  assert.equal(kimi.next, now + 3_600_000);

  // The window with the least left counts, whichever it is; one past its limit has nothing left.
  assert.deepEqual([kimi.left, kimi.low], [5, true]);
  assert.equal(row({}, checked([w(session, 104)])).left, 0);
  // Low: a ready account at 85% or more of any window.
  assert.equal(row({}, checked([w(session, 84.9), w({ name: "weeklyLimit" }, 10)])).low, false);
  assert.equal(row({}, checked([w(session, 8), w({ name: "weeklyLimit" }, 85)])).low, true);
  const cooling = row({ cooldowns: [{ scope: "credential", retry_at: at(20 * 60_000) }] }, checked([w(session, 100)]));
  assert.deepEqual([cooling.low, cooling.ready], [false, false]);

  // The reset of the most used window; of equal ones the last, and 0 when it is not reported.
  const day = 86_400_000;
  assert.equal(row({}, checked([w(session, 93), w({ name: "weekAll" }, 41, day)])).resets, now + 3_600_000);
  assert.equal(row({}, checked([w(session, 100), w({ name: "weekAll" }, 100, day)])).resets, now + day);
  assert.equal(row({}, checked([{ label: session, used: 93, reset: "" }])).resets, 0);
  assert.equal(row({}).resets, 0);

  // Sign in again: the last numbers stay, marked as old.
  const refused = row({ status: "error", status_message: "401 unauthorized" }, checked([w(session, 41)]));
  assert.deepEqual([refused.state.state, refused.left], ["signIn", 59]);
  assert.equal(refused.staleAt, now);
  assert.equal(row({}, checked([w(session, 41)])).staleAt, null);
});

test("the limit of a single feature leaves the account's row and state alone", () => {
  const windows: Window[] = [
    { label: { name: "weeklyLimit" }, used: 40, reset: at(60_000) },
    { label: { name: "weeklyLimit" }, used: 100, reset: at(90_000), group: "mini", isFurther: true },
  ];
  const row = accountRow({ ...required, status: "active" }, { windows, at: now }, true, now);
  assert.deepEqual([row.left, row.low, row.next], [60, false, now + 60_000]);
});

test("an account goes on with credits only past a full window, and only while it serves", () => {
  const limits = (used: number, balance: number): Limits => ({
    windows: [{ label: { name: "session" }, used, reset: "" }],
    at: now,
    usage: { credits: { isUnlimited: false, balance }, isSpendStopped: false },
  });
  const row = (a: object, q: Limits) => accountRow({ ...required, status: "active", ...a }, q, true, now);
  assert.equal(row({}, limits(100, 12)).onCredits, true);
  assert.equal(row({}, limits(99, 12)).onCredits, false);
  assert.equal(row({}, limits(100, 0)).onCredits, false);
  assert.equal(row({ disabled: true }, limits(100, 12)).onCredits, false);
  assert.equal(row({ cooldowns: [{ scope: "credential", retry_at: at(60_000) }] }, limits(100, 12)).onCredits, false);
  assert.equal(row({}, { windows: [{ label: { name: "session" }, used: 100, reset: "" }], at: now }).onCredits, false);
});

test("credential name: server-masked accounts stay intact and labels take precedence", () => {
  assert.equal(credName({ account_type: "api_key", account: "$secret", name: "claude-key.json" }), "$secret");
  assert.equal(credName({ account_type: "oauth", account: "me@example.com", name: "x.json" }), "me@example.com");
  assert.equal(credName({ account_type: "api_key", label: "Team key", account: "$secret" }), "Team key");
});

test("a disabled account's notice is not an upstream error", () => {
  assert.equal(upstreamMessage({ disabled: true, status_message: "disabled via management API" }), "");
  assert.equal(upstreamMessage({ status_message: "HTTP 401" }), "HTTP 401");
});

test("the usage report's name for an Interactions key reads as the family does", () => {
  assert.equal(label("gemini-interactions"), label("interactions"));
});

test("an account switched off by the server needs a person; one the operator switched off does not", () => {
  const off = (status_message?: string) => credState({ ...required, disabled: true, status_message }, now);
  assert.equal(off().state, "disabled");
  assert.equal(off("disabled via management API").state, "disabled");
  assert.deepEqual(off("account suspended"), { lamp: "bad", state: "suspended", detail: "account suspended" });
});

test("cooling models leave an account ready, listed soonest back first", () => {
  const cools = (model_key: string, retry: number, recover?: number) => ({ scope: "model", model_key, retry_at: at(retry), ...(recover === undefined ? {} : { recover_at: at(recover) }) });
  const a = { status: "active", cooldowns: [cools("slow", 60_000), cools("cut", 1_000, 90_000), cools("soon", 30_000), cools("back", -1_000)] };
  assert.deepEqual(coolingModels(a, now).map((c) => [c.model, c.until - now]), [["soon", 30_000], ["slow", 60_000], ["cut", 90_000]]);
  const state = credState(a, now);
  assert.deepEqual([state.state, state.modelsCooling], ["ready", 3]);
  assert.deepEqual(coolingModels({ cooldowns: [{ scope: "credential", retry_at: at(5_000) }] }, now), []);
});

test("a plan is named as the server writes it, capitalised; the period is the history's", () => {
  assert.equal(planName({ id_token: { plan_type: "pro" } }), "Pro");
  assert.equal(planName({ id_token: { plan_type: " team " } }), "Team");
  assert.equal(planName({ id_token: {} }), "");
  assert.equal(planName({}), "");
  // The one a check read stands where the server knows none.
  const read: Limits = { windows: [], at: now, usage: { plan: "Max 5x" } };
  assert.equal(planName({}, read), "Max 5x");
  assert.equal(planName({ id_token: { plan_type: "pro" } }, read), "Pro");
  const history = (n: number) => ({ total: Array<number>(n).fill(0), failed: Array<number>(n).fill(0) });
  assert.equal(recentMinutes([null, history(20), history(3)]), 200);
  assert.equal(recentMinutes([null]), 0);
  assert.equal(recentMinutes([]), 0);
});
