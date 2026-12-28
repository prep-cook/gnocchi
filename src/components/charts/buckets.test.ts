import { strict as assert } from "node:assert";
import { test } from "node:test";
import { bucketsOf, bucketSpan } from "./buckets.ts";

// A zone whose offset is not a whole hour.
process.env.TZ = "Asia/Kolkata";

test("bucketsOf: one row per bucket, named by the local time it starts", () => {
  const times = ["2026-11-08T09:10:00Z", "2026-11-08T09:20:00Z"];
  assert.deepEqual(bucketsOf({ times, total: [3, 5], failed: [0, 2] }), [
    { start: times[0], tick: "14:40", total: 3, failed: 0 },
    { start: times[1], tick: "14:50", total: 5, failed: 2 },
  ]);
  assert.deepEqual(bucketsOf(null), []);
});

test("a bucket's span is ten minutes of local time, also over midnight", () => {
  assert.equal(bucketSpan("2026-11-08T09:20:00Z"), "14:50-15:00");
  assert.equal(bucketSpan("2026-11-08T18:20:00Z"), "23:50-00:00");
});
