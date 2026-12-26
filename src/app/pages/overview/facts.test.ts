import { strict as assert } from "node:assert";
import { test } from "node:test";
import { toRows } from "../../../lib/accountRows.ts";
import { required } from "../../../lib/api/credential.testSupport.ts";
import type { Credential } from "../../../lib/api/credentials.ts";
import type { Limits } from "../../../lib/credentials.ts";
import { entriesOf } from "../../../lib/providerGroups.ts";
import { backSoon, leftOf, nextOf, providersOf } from "./facts.ts";

const now = Date.parse("2026-01-01T00:00:00Z");
const after = (hours: number) => new Date(now + hours * 3_600_000).toISOString();

type Given = { name: string; used?: number; reset?: number; back?: number; disabled?: boolean };

/** Accounts of one provider, each with the quota window and the cooldown it is given. */
function rowsOf(...given: Given[]) {
  const list = given.map(
    ({ name, back, disabled }) =>
      ({
        ...required,
        id: name,
        auth_index: name,
        name,
        status: "active",
        disabled: !!disabled,
        cooldowns: back ? [{ scope: "credential", retry_at: after(back), recover_at: "" }] : [],
      }) as unknown as Credential,
  );
  const limits = (a: Credential): Limits => {
    const { used, reset = 0 } = given.find((g) => g.name === a.name)!;
    if (used === undefined) return null;
    const window = { label: { name: "weekly" as const }, used, reset: reset ? after(reset) : "" };
    return { at: now, windows: [window] };
  };
  return toRows(list, { limits, hasSource: () => true }, now);
}

test("the mean quota leaves out what is unread, stale or switched off", () => {
  const rows = rowsOf(
    { name: "a", used: 20 },
    { name: "b", used: 60 },
    { name: "unread" },
    { name: "off", used: 100, disabled: true },
  );
  assert.equal(leftOf(rows), 60);
  const stale = rowsOf({ name: "c", used: 0 }).map((r) => ({
    ...r,
    view: { ...r.view, staleAt: now },
  }));
  assert.equal(leftOf([...rows, ...stale]), 60);
  assert.equal(leftOf(rowsOf({ name: "unread" })), null);
});

test("next is the soonest recovery; without one, the soonest reset", () => {
  const resets = [
    { name: "a", used: 10, reset: 1 },
    { name: "b", used: 90, reset: 5 },
    { name: "off", used: 90, reset: 0.5, disabled: true },
  ];
  assert.deepEqual(nextOf(rowsOf(...resets), now), { at: Date.parse(after(1)), isRecovery: false });
  const waiting = [
    { name: "v", back: 5 },
    { name: "w", back: 3 },
    { name: "back", back: -1 },
  ];
  assert.deepEqual(nextOf(rowsOf(...resets, ...waiting), now), {
    at: Date.parse(after(3)),
    isRecovery: true,
  });
  assert.equal(nextOf(rowsOf({ name: "a" }), now), null);
});

test("the rail lists what comes back, the soonest first", () => {
  const rows = rowsOf({ name: "late", back: 4 }, { name: "ready" }, { name: "early", back: 1 });
  assert.deepEqual(
    backSoon(rows, now).map(({ row }) => row.name),
    ["early", "late"],
  );
});

test("with the key report unread, a count with key groups is unknown, and so are its requests", () => {
  const card = { id: "claude", total: 2, ready: 1, unknown: 1, act: 0, wait: 0 };
  // The account's own history, which alone would undercount the provider.
  const rows = rowsOf({ name: "a" }).map((r) => ({
    ...r,
    account: { ...r.account, recent_requests: [{ time: "00:00-00:10", success: 1, failed: 0 }] },
  }));
  const reads = { rows, entries: [], now, usageAt: 0 };
  const [unread] = providersOf([card], { ...reads, usage: undefined });
  assert.equal(unread.ready, null);
  assert.equal(unread.requests, null);
  const [read] = providersOf([card], { ...reads, usage: {} });
  assert.equal(read.ready, 1);
});

test("a compatible group named like a native provider keeps its requests", () => {
  const config = {
    "api-keys": {
      claude: [{ keys: [{ auth_index: "native" }] }],
      "openai-compatibility": [{ name: "Claude", keys: [{ auth_index: "relay" }] }],
    },
  };
  const of = (success: number) => ({
    success,
    failed: 0,
    cooldowns: [],
    recent_requests: [{ time: "00:00-00:10", success, failed: 0 }],
  });
  const usage = { claude: { native: of(2), relay: of(5) } };
  const cards = ["claude", "openai-compatibility"].map(
    (id) => ({ id, total: 1, ready: 1, unknown: 0, act: 0, wait: 0 }) as const,
  );
  const entries = entriesOf(config, usage, String).flatMap(([, list]) => list);
  const reads = { rows: [], usage, entries, now, usageAt: now };
  assert.deepEqual(
    providersOf([...cards], reads).map((p) => p.requests?.buckets.total),
    [[2], [5]],
  );
});

test("requests are unknown, not 0, where a read they need is older than the period", () => {
  const history = (time: string) => [{ time, success: 1, failed: 0 }];
  const rows = rowsOf({ name: "a" }).map((r) => ({
    ...r,
    account: { ...r.account, recent_requests: history("04:00-04:10") },
  }));
  const usage = {
    claude: {
      key: { success: 1, failed: 0, recent_requests: history("00:00-00:10"), cooldowns: [] },
    },
  };
  const old = now - 4 * 3_600_000;
  const card = { id: "claude", total: 2, ready: 1, unknown: 0, act: 0, wait: 0 };
  const requestsOf = (reads: object, total = 2) =>
    providersOf([{ ...card, total }], { rows, usage, entries: [], now, usageAt: now, ...reads })[0]
      .requests?.total ?? null;
  assert.equal(requestsOf({ usageAt: old }), null);
  // Within the period by its age, but with no bucket of it left.
  assert.equal(requestsOf({ usageAt: now - 9 * 60_000 }), null);
  // A key added since the old report, which was empty.
  assert.equal(requestsOf({ usageAt: old, usage: {} }), null);
  // The accounts' read is the old one.
  assert.equal(requestsOf({ now: old, usageAt: now }), null);
  // Without a key group the keys' read is not needed.
  assert.equal(requestsOf({ usageAt: old, usage: {} }, 1), 1);
});

test("a card adds up the period's requests and failures, of accounts and keys together", () => {
  const history = (...counts: [number, number][]) =>
    counts.map(([success, failed], i) => ({ time: `00:${i}0-00:${i + 1}0`, success, failed }));
  const rows = rowsOf({ name: "a" }).map((r) => ({
    ...r,
    account: { ...r.account, recent_requests: history([3, 1], [0, 0]) },
  }));
  const usage = {
    claude: {
      key: { success: 5, failed: 2, recent_requests: history([1, 0], [4, 2]), cooldowns: [] },
    },
  };
  const card = { id: "claude", total: 2, ready: 2, unknown: 0, act: 0, wait: 0 };
  const [{ requests }] = providersOf([card], { rows, usage, entries: [], now, usageAt: now });
  assert.deepEqual(
    [requests?.minutes, requests?.total, requests?.failed, requests?.buckets.failed],
    [20, 11, 3, [1, 2]],
  );
});
