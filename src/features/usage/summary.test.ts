import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "../../lib/api/credentials.ts";
import { keysOf, reportOf, totalTraffic } from "../../lib/traffic.ts";
import { sources, trafficOf } from "./summary.ts";

const bucketsOf = (...pairs: [number, number][]) =>
  pairs.map(([success, failed], i) => ({ time: `t${i}`, success, failed }));
const at = { files: 1, usage: 1 };
const times = ["t0", "t1"];
const now = Date.parse("2026-11-08T12:00:00Z");
const account = (name: string, fields: Partial<Credential> = {}) =>
  ({ name, provider: "codex", status: "active", cooldowns: [], ...fields }) as Credential;

test("sources: accounts summed per provider, keys per provider, busiest first, unreported last", () => {
  const files = [
    account("a", { recent_requests: bucketsOf([1, 0], [1, 1]) }),
    account("b", { recent_requests: bucketsOf([0, 0], [1, 0]) }),
    account("c", { provider: "claude", recent_requests: undefined as never }),
  ];
  const usage = {
    codex: {
      "u|k1": { success: 0, failed: 0, cooldowns: [], recent_requests: bucketsOf([5, 0], [0, 0]) },
      "u|k2": { success: 0, failed: 0, cooldowns: [], recent_requests: bucketsOf([0, 0], [2, 2]) },
    },
  };
  const rows = sources(files, usage, at);
  assert.deepEqual(
    rows.map((r) => [r.key, r.buckets, r.total, r.failed]),
    [
      ["keys:codex", { total: [5, 4], failed: [0, 2], times }, 9, 2],
      ["accounts:codex", { total: [1, 3], failed: [0, 1], times }, 4, 1],
      ["accounts:claude", null, null, null],
    ],
  );
  assert.deepEqual(trafficOf(rows, "accounts:codex"), { total: [1, 3], failed: [0, 1], times });
  assert.deepEqual(trafficOf(rows, ""), { total: [6, 7], failed: [0, 3], times });
  assert.equal(trafficOf(rows, "accounts:claude"), null);
});

test("sources: an unread source adds no rows", () => {
  assert.deepEqual(sources(null, null, at), []);
  const keys = {
    "u|k": { success: 0, failed: 0, cooldowns: [], recent_requests: bucketsOf([0, 0]) },
  };
  const rows = sources(null, { gemini: keys }, at);
  assert.deepEqual(
    rows.map((r) => r.via),
    ["keys"],
  );
});

test("the chart takes its times from the key usage when there are no account files", () => {
  const recent_requests = [
    { time: "14:40-14:50", success: 1, failed: 0 },
    { time: "14:50-15:00", success: 0, failed: 0 },
  ];
  const usage = { claude: { a: { success: 1, failed: 0, cooldowns: [], recent_requests } } };
  const spans = ["14:40-14:50", "14:50-15:00"];
  assert.deepEqual(trafficOf(sources([], usage, at), "")?.times, spans);
  assert.deepEqual(trafficOf(sources(null, usage, at), "")?.times, spans);
  assert.equal(trafficOf(sources(null, null, at), ""), null);
});

test("a source is failing at half of its requests, and failing sources come first", () => {
  const usage = {
    gemini: {
      k: { success: 0, failed: 0, cooldowns: [], recent_requests: bucketsOf([1, 0], [0, 1]) },
    },
    codex: {
      k: { success: 0, failed: 0, cooldowns: [], recent_requests: bucketsOf([5, 4], [0, 0]) },
    },
    claude: {
      k: { success: 0, failed: 0, cooldowns: [], recent_requests: bucketsOf([1, 3], [0, 0]) },
    },
  };
  // As the server answers: every history has the same buckets.
  const files = [account("a", { recent_requests: bucketsOf([20, 0], [0, 0]) })];
  const rows = sources(files, usage, at);
  assert.deepEqual(
    rows.map((r) => [r.key, r.isFailing]),
    [
      ["keys:claude", true],
      ["keys:gemini", true],
      ["accounts:codex", false],
      ["keys:codex", false],
    ],
  );
});

test("reads a bucket apart are on the same buckets", () => {
  const files = [account("a", { recent_requests: bucketsOf([1, 0], [2, 0]) })];
  const later = [
    { time: "t1", success: 3, failed: 0 },
    { time: "t2", success: 4, failed: 0 },
  ];
  const usage = { gemini: { k: { success: 0, failed: 0, cooldowns: [], recent_requests: later } } };
  const rows = sources(files, usage, { files: 1, usage: 2 });
  assert.deepEqual(trafficOf(rows, "accounts:codex")?.total, [2, 0]);
  assert.deepEqual(trafficOf(rows, ""), { total: [5, 4], failed: [0, 0], times: ["t1", "t2"] });
});

test("a kept key report counts while the buckets reach it, as on Overview, and then has no rows", () => {
  const files = [account("a", { recent_requests: bucketsOf([1, 0], [2, 0]) })];
  const kept = { success: 0, failed: 0, cooldowns: [], recent_requests: bucketsOf([3, 0], [4, 1]) };
  const usage = { gemini: { k: kept } };
  const listed = (age: number) => {
    const rows = sources(files, usage, { files: now, usage: now - age });
    const reports = [reportOf(now, files), reportOf(now - age, keysOf(usage))];
    assert.deepEqual(trafficOf(rows, ""), totalTraffic(reports));
    return rows.map((r) => r.key);
  };
  // Two buckets cover 20 minutes.
  assert.deepEqual(listed(20 * 60_000 - 1), ["keys:gemini", "accounts:codex"]);
  assert.deepEqual(listed(20 * 60_000), ["accounts:codex"]);
});

test("a kept key report that shares no bucket with the ones shown has no rows, though it is recent", () => {
  const files = [account("a", { recent_requests: bucketsOf([1, 0], [2, 0]) })];
  const listed = (...spans: string[]) => {
    const recent_requests = spans.map((time) => ({ time, success: 5, failed: 0 }));
    const usage = { gemini: { k: { success: 0, failed: 0, cooldowns: [], recent_requests } } };
    const rows = sources(files, usage, { files: now, usage: now - 11 * 60_000 });
    return rows.map((r) => r.key);
  };
  assert.deepEqual(listed("before-1", "before-0"), ["accounts:codex"]);
  assert.deepEqual(listed("before-0", "t0"), ["keys:gemini", "accounts:codex"]);
  // Keys without any history yet are listed, but add nothing.
  assert.deepEqual(listed(), ["accounts:codex", "keys:gemini"]);
});

test("a source without a history counts as unknown, one that had no request counts as zero", () => {
  const files = [
    account("a", { provider: "claude", recent_requests: undefined as never }),
    account("b", { recent_requests: bucketsOf([0, 0], [0, 0]) }),
  ];
  const usage = { gemini: { k: { success: 0, failed: 0, cooldowns: [], recent_requests: [] } } };
  const rows = sources(files, usage, at);
  assert.deepEqual(
    rows.map((r) => [r.key, r.total, r.failed]),
    [
      ["accounts:codex", 0, 0],
      ["accounts:claude", null, null],
      ["keys:gemini", null, null],
    ],
  );
});
