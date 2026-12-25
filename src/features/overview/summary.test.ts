import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "../../lib/api/credentials.ts";
import { toRows } from "../../lib/accountRows.ts";
import {
  firstRows,
  keyFamiliesOf,
  keyTotals,
  noticesOf,
  providersOf,
  servingOf,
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

test("a server with provider keys and no account can serve, and their traffic counts", () => {
  const used = { claude: { a: { success: 1, failed: 0, recent_requests: [] } } };
  assert.deepEqual(servingOf([], 0, {}), { count: 0, hasTraffic: false });
  assert.deepEqual(servingOf([], 2, null), { count: 2, hasTraffic: false });
  assert.deepEqual(servingOf([], 1, used), { count: 1, hasTraffic: true });
  assert.equal(servingOf(undefined, 1, used), undefined);
  assert.equal(servingOf([], undefined, used), undefined);
});
