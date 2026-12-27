import assert from "node:assert/strict";
import { test } from "node:test";
import { readTokens, writeTokens } from "./tokenUnits.ts";

test("a stored limit is shown in the largest unit with at most three decimals", () => {
  for (const [tokens, count, unit] of [
    [500, 500, "Token"],
    [9_838, 9.838, "K"],
    [500_000, 500, "K"],
    [5_000_000, 5, "M"],
    [1_005_000, 1.005, "M"],
    [1_234_567, 1234.567, "K"],
    [1_200_000_000, 1.2, "B"],
  ] as const) {
    assert.deepEqual(readTokens(tokens), { count, unit });
    assert.equal(writeTokens({ count, unit }), tokens);
  }
});

test("an empty limit starts at millions and writes none", () => {
  assert.deepEqual(readTokens(null), { count: null, unit: "M" });
  assert.equal(writeTokens({ count: null, unit: "K" }), null);
});

test("part of a token is not rounded away", () => {
  assert.equal(writeTokens({ count: 1.5, unit: "Token" }), 1.5);
  assert.equal(writeTokens({ count: 1.2345678, unit: "M" }), 1_234_567.8);
});
