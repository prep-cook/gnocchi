import assert from "node:assert/strict";
import { test } from "node:test";
import { nanoseconds, readDuration, writeDuration } from "./duration.ts";

test("a duration of one unit is shown as it is written, and written back the same", () => {
  for (const [text, count, unit] of [
    ["1h", 1, "hours"],
    ["90m", 90, "minutes"],
    ["3600s", 3600, "seconds"],
    ["1.5h", 1.5, "hours"],
  ] as const) {
    assert.deepEqual(readDuration(text), { count, unit });
    assert.equal(writeDuration({ count, unit }), text);
  }
});

test("a duration of several units is shown in the longest that holds it exactly", () => {
  assert.deepEqual(readDuration("1h30m"), { count: 90, unit: "minutes" });
  assert.deepEqual(readDuration("1h60m"), { count: 2, unit: "hours" });
  assert.deepEqual(readDuration("1m30s"), { count: 90, unit: "seconds" });
  assert.deepEqual(readDuration("5000ms"), { count: 5, unit: "seconds" });
});

test("what the field cannot show exactly is not shown as something near", () => {
  for (const text of ["500ms", "1h500ms", "3000h1ns", "soon", "90", "-5m"])
    assert.equal(readDuration(text), null, text);
});

test("an empty field holds no number and writes no duration", () => {
  assert.equal(readDuration("")?.count, null);
  assert.equal(writeDuration({ count: null, unit: "hours" }), "");
});

test("the length counts every pair", () => {
  assert.equal(nanoseconds("1m1s"), 61e9);
  assert.equal(nanoseconds("1 h"), null);
});
