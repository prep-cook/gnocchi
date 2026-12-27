import assert from "node:assert/strict";
import { test } from "node:test";
import { expiryWords, percentUsed, stateOf } from "./keyWords.ts";

/** Noon of a day, here: the tests hold in every time zone. */
const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).getTime();
const now = at(10);
const iso = (time: number) => new Date(time).toISOString();

test("each of the server's states has its look, and an unread or unknown one none", () => {
  const looks = ["ready", "limit_reached", "expired", "disabled"].map((s) => stateOf(s)?.look);
  assert.deepEqual(looks, ["ready", "attention", "waiting", "off"]);
  assert.equal(stateOf("limit_reached")?.word(), "Limit reached");
  assert.equal(stateOf(undefined), null);
  assert.equal(stateOf("toString"), null);
});

test("used of limit is a whole percent up to 100", () => {
  assert.equal(percentUsed(0, 8), 0);
  assert.equal(percentUsed(7, 8), 87);
  assert.equal(percentUsed(12, 8), 100);
  // 29 / 100 * 100 is a little under 29.
  assert.equal(percentUsed(29, 100), 29);
  assert.equal(percentUsed(0, 0), 100);
});

test("an expiry reads as days left, today, or the day once it has passed", () => {
  assert.equal(expiryWords(undefined, now), "Never");
  assert.equal(expiryWords(iso(at(10, 23)), now), "Today");
  assert.equal(expiryWords(iso(at(11, 1)), now), "in 1 day");
  assert.equal(expiryWords(iso(at(22)), now), "in 12 days");
  assert.equal(expiryWords(iso(at(7)), now), "Jan 7, 2027");
});
