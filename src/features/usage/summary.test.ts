import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "../../lib/api/credentials.ts";
import type { UsageRecord } from "../../lib/api/observability.ts";
import { keysOf, reportOf, totalTraffic } from "../../lib/traffic.ts";
import { cleanEvent } from "../../lib/usage.ts";
import { addBatch, areKeysCounted, leaders, peaks, recent, sources, trafficOf } from "./summary.ts";

const bucketsOf = (...pairs: [number, number][]) =>
  pairs.map(([success, failed], i) => ({ time: `t${i}`, success, failed }));
const at = { files: 1, usage: 1 };
const times = ["t0", "t1"];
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
      "u|k1": { success: 0, failed: 0, recent_requests: bucketsOf([5, 0], [0, 0]) },
      "u|k2": { success: 0, failed: 0, recent_requests: bucketsOf([0, 0], [2, 2]) },
    },
  };
  const rows = sources(files, usage, at);
  assert.deepEqual(
    rows.map((r) => [r.key, r.buckets, r.total, r.failed]),
    [
      ["keys:codex", { total: [5, 4], failed: [0, 2], times }, 9, 2],
      ["accounts:codex", { total: [1, 3], failed: [0, 1], times }, 4, 1],
      ["accounts:claude", null, 0, 0],
    ],
  );
  assert.deepEqual(trafficOf(rows, "accounts:codex"), { total: [1, 3], failed: [0, 1], times });
  assert.deepEqual(trafficOf(rows, ""), { total: [6, 7], failed: [0, 3], times });
  assert.equal(trafficOf(rows, "accounts:claude"), null);
});

test("sources: an unread source adds no rows", () => {
  assert.deepEqual(sources(null, null, at), []);
  const keys = { "u|k": { success: 0, failed: 0, recent_requests: bucketsOf([0, 0]) } };
  const rows = sources(null, { gemini: keys }, at);
  assert.deepEqual(
    rows.map((r) => r.via),
    ["keys"],
  );
});

test("peaks: the busiest bucket and the one with most failures, none without requests", () => {
  assert.deepEqual(peaks({ total: [2, 9, 9, 4], failed: [0, 1, 3, 3] }), {
    total: 24,
    failed: 7,
    busiest: { at: 1, count: 9 },
    worst: { at: 2, count: 3 },
  });
  assert.deepEqual(peaks({ total: [0, 0], failed: [0, 0] }).busiest, null);
});

test("leaders: the busiest source by requests, the worst by failed share, none without failures", () => {
  const files = [
    account("a", { recent_requests: bucketsOf([8, 2]) }),
    account("b", { provider: "claude", recent_requests: bucketsOf([1, 1]) }),
  ];
  const lead = leaders(sources(files, null, at));
  assert.equal(lead?.busiest.key, "accounts:codex");
  assert.equal(lead?.busiestShare, 10 / 12);
  assert.equal(lead?.worst?.key, "accounts:claude");
  assert.equal(lead?.worstShare, 0.5);
  const served = [account("a", { recent_requests: bucketsOf([3, 0]) })];
  const calm = leaders(sources(served, null, at));
  assert.equal(calm?.worst, null);
  assert.equal(leaders(sources(null, null, at)), null);
});

const now = Date.parse("2026-11-08T12:00:00Z");
const record = (id: string, ago: number) =>
  ({ request_id: id, timestamp: new Date(now - ago).toISOString(), model: "m" }) as UsageRecord;

test("addBatch: drops records that are not JSON and events older than one hour", () => {
  const kept = cleanEvent(record("old-but-kept", 3_599_000));
  const stale = cleanEvent(record("stale", 3_600_000));
  const next = addBatch([stale, kept], ["not json", record("new", 0)], now);
  assert.deepEqual(
    next.map((e) => e.id),
    ["old-but-kept", "new"],
  );
});

test("addBatch: keeps the newest 2,000", () => {
  const many = Array.from({ length: 1_999 }, (_, i) => cleanEvent(record(`e${i}`, 1_000)));
  const next = addBatch(many, [record("x", 0), record("y", 0)], now);
  assert.equal(next.length, 2_000);
  assert.equal(next[0].id, "e1");
  assert.equal(next.at(-1)?.id, "y");
});

test("recent: an hour after the last drain the held events are gone", () => {
  const held = [cleanEvent(record("a", 0)), cleanEvent(record("b", -30 * 60_000))];
  assert.deepEqual(
    recent(held, now + 75 * 60_000).map((e) => e.id),
    ["b"],
  );
  assert.deepEqual(recent(held, now + 2 * 3_600_000), []);
});

test("the chart takes its times from the key usage when there are no account files", () => {
  const recent_requests = [
    { time: "14:40-14:50", success: 1, failed: 0 },
    { time: "14:50-15:00", success: 0, failed: 0 },
  ];
  const usage = { claude: { a: { success: 1, failed: 0, recent_requests } } };
  const spans = ["14:40-14:50", "14:50-15:00"];
  assert.deepEqual(trafficOf(sources([], usage, at), "")?.times, spans);
  assert.deepEqual(trafficOf(sources(null, usage, at), "")?.times, spans);
  assert.equal(trafficOf(sources(null, null, at), ""), null);
});

test("a source is failing at half of its requests, and failing sources come first", () => {
  const usage = {
    gemini: { k: { success: 0, failed: 0, recent_requests: bucketsOf([1, 0], [0, 1]) } },
    codex: { k: { success: 0, failed: 0, recent_requests: bucketsOf([5, 4], [0, 0]) } },
    claude: { k: { success: 0, failed: 0, recent_requests: bucketsOf([1, 3], [0, 0]) } },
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
  const usage = { gemini: { k: { success: 0, failed: 0, recent_requests: later } } };
  const rows = sources(files, usage, { files: 1, usage: 2 });
  assert.deepEqual(trafficOf(rows, "accounts:codex")?.total, [2, 0]);
  assert.deepEqual(trafficOf(rows, ""), { total: [5, 4], failed: [0, 0], times: ["t1", "t2"] });
});

test("a kept key report counts while the buckets reach it, as on Overview, and then has no rows", () => {
  const files = [account("a", { recent_requests: bucketsOf([1, 0], [2, 0]) })];
  const kept = { success: 0, failed: 0, recent_requests: bucketsOf([3, 0], [4, 1]) };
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
    const usage = { gemini: { k: { success: 0, failed: 0, recent_requests } } };
    const read = [files, usage, { files: now, usage: now - 11 * 60_000 }] as const;
    return [areKeysCounted(...read), sources(...read).map((r) => r.key)];
  };
  assert.deepEqual(listed("before-1", "before-0"), [false, ["accounts:codex"]]);
  assert.deepEqual(listed("before-0", "t0"), [true, ["keys:gemini", "accounts:codex"]]);
  // Keys without any history yet are listed, but add nothing.
  assert.deepEqual(listed(), [false, ["accounts:codex", "keys:gemini"]]);
});
