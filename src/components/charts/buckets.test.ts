import { strict as assert } from "node:assert";
import { test } from "node:test";
import { bucketsOf } from "./buckets.ts";

test("bucketsOf: one row per bucket, named by the time it starts", () => {
  const times = ["14:40-14:50", "14:50-15:00"];
  assert.deepEqual(bucketsOf({ times, total: [3, 5], failed: [0, 2] }), [
    { tick: "14:40", total: 3, failed: 0 },
    { tick: "14:50", total: 5, failed: 2 },
  ]);
  assert.deepEqual(bucketsOf(null), []);
});
