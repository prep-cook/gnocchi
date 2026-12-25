import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "../../lib/api/credentials.ts";
import { toRows } from "../../lib/accountRows.ts";
import {
  failures,
  firstRows,
  keyFamiliesOf,
  keysOf,
  keyTotals,
  noticesOf,
  providersOf,
  reportOf,
  servingOf,
  totalTraffic,
} from "./summary.ts";

const now = Date.parse("2026-11-08T12:00:00Z");
const account = (name: string, fields: Partial<Credential> = {}) =>
  ({ name, provider: "codex", status: "active", cooldowns: [], ...fields }) as Credential;
const bucketsOf = (...pairs: [number, number][]) =>
  pairs.map(([success, failed], i) => ({ time: `t${i}`, success, failed }));

test("notices: no client key, then failing provider keys; nothing while they are unknown", () => {
  assert.deepEqual(noticesOf(0, 2), [{ kind: "noKeys" }, { kind: "keysFailing", count: 2 }]);
  assert.deepEqual(noticesOf(2, 0), []);
  assert.deepEqual(noticesOf(undefined, undefined), []);
});

test("providers: accounts that can serve out of all, the provider with the most first", () => {
  const list = [
    account("a", { provider: "claude" }),
    account("b"),
    account("c", { disabled: true }),
    account("d", { provider: "devin", status: "error", status_message: "boom" }),
  ];
  const quota = { limits: () => null, isLive: () => false, hasSource: () => false };
  assert.deepEqual(providersOf(toRows(list, quota, now)), [
    { provider: "codex", ready: 1, total: 2 },
    { provider: "claude", ready: 1, total: 1 },
    { provider: "devin", ready: 0, total: 1 },
  ]);
});

test("provider keys: ready is unknown without a usage report, not all of them", () => {
  const config = {
    "api-keys": {
      claude: [{ "@id": "a", keys: [{ auth_index: "bad" }, { auth_index: "good" }] }],
      codex: [{ "@id": "b", disabled: true, keys: [{ auth_index: "off" }] }],
    },
  };
  const usage = { claude: { bad: { success: 0, failed: 2, recent_requests: bucketsOf([0, 2]) } } };
  const known = keyFamiliesOf(config, usage);
  assert.deepEqual(known, [
    { family: "claude", total: 2, ready: 1, failing: 1 },
    { family: "codex", total: 1, ready: 0, failing: 0 },
  ]);
  assert.deepEqual(keyTotals(known), { total: 3, ready: 1, failing: 1 });
  const unknown = keyFamiliesOf(config, null);
  const readiness = unknown.map((f) => f.ready);
  assert.deepEqual(readiness, [null, 0]);
  assert.deepEqual(keyTotals(unknown), { total: 3, ready: null, failing: 0 });
  assert.deepEqual(keyTotals([]), { total: 0, ready: 0, failing: 0 });
});

test("a group's first rows, and the held account that was pushed past them", () => {
  const quota = { limits: () => null, isLive: () => false, hasSource: () => false };
  const files = ["a", "b", "c", "d"].map((name) => account(name));
  const list = toRows(files, quota, now);
  const names = (held: string[]) => firstRows(list, 2, held).map((r) => r.name);
  assert.deepEqual(names([]), ["a", "b"]);
  assert.deepEqual(names([list[3].id]), ["a", "b", "d"]);
  assert.deepEqual(names([list[0].id]), ["a", "b"]);
});

test("traffic: accounts and provider keys add up per bucket; nothing reported is null", () => {
  const files = [
    account("a", { recent_requests: bucketsOf([2, 1], [3, 0]) }),
    account("c", { provider: "claude", recent_requests: undefined as never }),
  ];
  const usage = {
    openrouter: { "u|k1": { success: 0, failed: 0, recent_requests: bucketsOf([4, 2], [0, 0]) } },
  };
  assert.deepEqual(totalTraffic([reportOf(now, files), reportOf(now, keysOf(usage))]), {
    total: [9, 3],
    failed: [3, 0],
    times: ["t0", "t1"],
  });
  assert.equal(totalTraffic([reportOf(now, [files[1]]), reportOf(0, keysOf(null))]), null);
});

/** A report of one source: `requests` in the buckets from t<from> on, one of each failed. */
const reported = (at: number, from: number, ...requests: number[]) =>
  reportOf(at, [
    {
      recent_requests: requests.map((n, i) => ({
        time: `t${from + i}`,
        success: n - 1,
        failed: 1,
      })),
    },
  ]);

test("reports a bucket apart add up by the bucket's span, on the axis received last", () => {
  const ahead = { total: [22, 33, 4], failed: [2, 2, 1], times: ["t1", "t2", "t3"] };
  // The accounts have the new bucket first, then the keys; the order of the reads says nothing.
  const accountsFirst = [reported(now + 1, 1, 2, 3, 4), reported(now, 0, 10, 20, 30)];
  assert.deepEqual(totalTraffic(accountsFirst), ahead);
  const keysFirst = [reported(now, 0, 10, 20, 30), reported(now + 1, 1, 2, 3, 4)];
  assert.deepEqual(totalTraffic(keysFirst), ahead);
});

test("a report older than the time it covers adds nothing, though its spans come back", () => {
  const fresh = reported(now, 0, 2, 3, 4);
  const alone = { total: [2, 3, 4], failed: [1, 1, 1], times: ["t0", "t1", "t2"] };
  const kept = (age: number) => totalTraffic([fresh, reported(now - age, 0, 10, 20, 30)]);
  assert.deepEqual(kept(24 * 3_600_000), alone);
  // Three buckets cover 30 minutes.
  assert.deepEqual(kept(30 * 60_000), alone);
  assert.deepEqual(kept(30 * 60_000 - 1)?.total, [12, 23, 34]);
  // An answer without any account is as good a clock.
  const old = reported(now - 24 * 3_600_000, 0, 10, 20, 30);
  assert.deepEqual(totalTraffic([reportOf(now, []), old]), { total: [], failed: [], times: [] });
});

test("failures: none without requests, else the failed share", () => {
  assert.deepEqual(failures({ total: [0, 0], failed: [0, 0] }), {
    total: 0,
    failed: 0,
    share: null,
  });
  assert.deepEqual(failures({ total: [6, 2], failed: [2, 0] }), {
    total: 8,
    failed: 2,
    share: 0.25,
  });
});

test("key-only traffic supplies bucket times without OAuth accounts", () => {
  const history = bucketsOf([4, 1], [2, 0]);
  const usage = { openrouter: { key: { success: 6, failed: 1, recent_requests: history } } };
  const keys = reportOf(now, keysOf(usage));
  assert.deepEqual(totalTraffic([reportOf(now, []), keys])?.times, ["t0", "t1"]);
  // Nor does an account whose history is empty or shorter take them away.
  const empty = [account("a", { recent_requests: [] })];
  assert.deepEqual(totalTraffic([reportOf(now + 1, empty), keys])?.times, ["t0", "t1"]);
  const short = [account("a", { recent_requests: bucketsOf([1, 0]) })];
  assert.deepEqual(totalTraffic([reportOf(now - 1, short), keys])?.total, [6, 2]);
});

test("a server with provider keys and no account can serve, and their traffic counts", () => {
  const used = { claude: { a: { success: 1, failed: 0, recent_requests: [] } } };
  assert.deepEqual(servingOf([], 0, {}), { count: 0, hasTraffic: false });
  assert.deepEqual(servingOf([], 2, null), { count: 2, hasTraffic: false });
  assert.deepEqual(servingOf([], 1, used), { count: 1, hasTraffic: true });
  assert.equal(servingOf(undefined, 1, used), undefined);
  assert.equal(servingOf([], undefined, used), undefined);
});
