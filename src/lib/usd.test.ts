import assert from "node:assert/strict";
import { test } from "node:test";
import { dollars, usd, usdLeft, usdPercent } from "./usd.ts";

test("an amount has two decimals from one cent up, and says when it is below", () => {
  assert.equal(usd("0.000000000"), "$0.00");
  assert.equal(usd("0.000000023"), "< $0.01");
  assert.equal(usd("0.009999999"), "< $0.01");
  assert.equal(usd("0.010000000"), "$0.01");
  assert.equal(usd("1234567.891000000"), "$1,234,567.89");
  // As a binary number it is a little less than 1.005 and would round down.
  assert.equal(usd("1.005000000"), "$1.01");
});

test("a price or a limit shows whole dollars bare, else cents and every further decimal", () => {
  assert.deepEqual(
    ["3", "0", "0.5", "1.25", "0.0375", 1200, 1_000_000, 0.000001].map((each) => dollars(each)),
    ["$3", "$0", "$0.50", "$1.25", "$0.0375", "$1,200", "$1,000,000", "$0.000001"],
  );
});

test("the percent and the rest are of the decimal amounts, not of their binary neighbours", () => {
  assert.equal(usdPercent("0.290000000", 1), 29);
  assert.equal(usdPercent("9.999999999", 10), 99);
  assert.equal(usdPercent("10.400000000", "10"), 100);
  assert.equal(usdLeft("3.200000000", "10"), "6.8");
  assert.equal(usdLeft("10.400000000", "10"), "0");
});
