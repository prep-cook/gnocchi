import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import {
  axisOf,
  failures,
  isCounted,
  keysOf,
  merged,
  periodMinutes,
  reportOf,
  totalTraffic,
} from "./traffic.ts";

const now = Date.parse("2026-11-08T12:00:00Z");
const account = (name: string, fields: Partial<Credential> = {}) =>
  ({ name, provider: "codex", status: "active", cooldowns: [], ...fields }) as Credential;
const bucketsOf = (...pairs: [number, number][]) =>
  pairs.map(([success, failed], i) => ({ time: `t${i}`, success, failed }));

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

test("a kept report is counted until it is older than the buckets, and never without a history", () => {
  const fresh = reported(now, 0, 2, 3, 4);
  const isKeptCounted = (age: number) => {
    const kept = reported(now - age, 0, 10, 20, 30);
    return isCounted(kept, axisOf([fresh, kept]));
  };
  assert.equal(isKeptCounted(30 * 60_000 - 1), true);
  assert.equal(isKeptCounted(30 * 60_000), false);
  assert.equal(isCounted(reportOf(now, []), axisOf([fresh])), false);
});

/** One source's 20 buckets as the server answers at `at`: the last one is not over yet. */
const answeredAt = (at: number) => {
  const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);
  const start = Math.floor(at / 600_000) * 600_000;
  const recent_requests = Array.from({ length: 20 }, (_, i) => {
    const from = start - (19 - i) * 600_000;
    return { time: `${clock(from)}-${clock(from + 600_000)}`, success: 1, failed: 0 };
  });
  return reportOf(at, [{ recent_requests }]);
};

test("a kept report of 191 minutes ago counts only while a bucket of it is still shown", () => {
  const minute = 60_000;
  const countedAt = (at: number) => {
    const reports = [answeredAt(at), answeredAt(at - 191 * minute)];
    return [isCounted(reports[1], axisOf(reports)), totalTraffic(reports)?.total[0]];
  };
  // At 12:00 the oldest bucket shown is 08:50-09:00, and the kept report ends with 08:40-08:50.
  assert.deepEqual(countedAt(now), [false, 1]);
  // At 12:05 it ends with the oldest one shown.
  assert.deepEqual(countedAt(now + 5 * minute), [true, 2]);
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

test("a source alone is drawn on the buckets all sources share", () => {
  const accounts = reported(now, 0, 10, 20, 30);
  const keys = reported(now + 1, 1, 2, 3, 4);
  const axis = axisOf([accounts, keys]);
  assert.deepEqual(axis, { at: now + 1, times: ["t1", "t2", "t3"] });
  assert.deepEqual(totalTraffic([accounts], axis)?.total, [20, 30, 0]);
  assert.equal(totalTraffic([reportOf(now, [])], axis), null);
  // Its spans are the same a day later, but its requests are not these.
  const old = reported(now - 24 * 3_600_000, 1, 2, 3, 4);
  assert.deepEqual(totalTraffic([old], axis)?.total, [0, 0, 0]);
});

test("the period is what the buckets cover, and none without a history", () => {
  const buckets = (n: number) => ({ total: [], failed: [], times: Array(n).fill("t") });
  assert.equal(periodMinutes(buckets(20)), 200);
  assert.equal(periodMinutes(buckets(0)), 0);
  assert.equal(periodMinutes(null), 0);
  assert.equal(periodMinutes(undefined), 0);
});

test("merged buckets are counted back from the last one", () => {
  const five = {
    times: ["10:00-10:10", "10:10-10:20", "10:20-10:30", "10:30-10:40", "10:40-10:50"],
    total: [1, 2, 3, 4, 5],
    failed: [0, 1, 0, 1, 0],
  };
  assert.deepEqual(merged(five, 2), {
    times: ["10:00-10:10", "10:10-10:30", "10:30-10:50"],
    total: [1, 5, 9],
    failed: [0, 1, 1],
  });
  assert.deepEqual(merged({ times: [], total: [], failed: [] }, 2), {
    times: [],
    total: [],
    failed: [],
  });
});
