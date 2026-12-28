import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelPrice } from "./api/modelPrices.ts";
import { absent } from "./configPath.ts";
import {
  dollars,
  draftOfPrice,
  emptyField,
  entryOfPrice,
  priceChange,
  priceUnder,
  withoutPrice,
  withPrice,
  wrongPrices,
} from "./ownPrices.ts";

const listed = (model: string, input: string, output: string): ModelPrice => ({
  provider: "claude",
  key_group: null,
  model,
  price: null,
  origin: "list",
  default: { input, output, cache_read: "0.3", cache_write: "3.75" },
  multiplier: null,
});

test("an empty price stays out of the entry, and 0 is kept as free", () => {
  const draft = { ...draftOfPrice(), input: 0, "cache-read": 0.25 };
  const entry = entryOfPrice(" gpt-5 ", draft);
  assert.deepEqual(entry, { match: "gpt-5", input: 0, "cache-read": 0.25 });
  assert.deepEqual(draftOfPrice(entry), draft);
  assert.deepEqual(wrongPrices({ ...draft, output: -1 }), ["output"]);
});

test("the last entry wins, so one for a model goes after the patterns", () => {
  const stored = [
    { match: "claude-*", input: 1 },
    { match: "gpt-5", input: 2 },
  ];
  const model = { match: "claude-opus", input: 3 };
  assert.deepEqual(withPrice(stored, model), [...stored, model]);
  const again = { match: "GPT-5", output: 9 };
  assert.deepEqual(withPrice(stored, again), [stored[0], again]);
  const pattern = { match: "*", input: 4 };
  assert.deepEqual(withPrice(stored, pattern), [stored[0], pattern, stored[1]]);
  const wider = { match: "claude-*", input: 5 };
  assert.deepEqual(withPrice(stored, wider), [wider, stored[1]]);
  assert.deepEqual(withoutPrice(stored, "Gpt-5"), [stored[0]]);
});

test("a price saved as it was keeps its place before the later entry that wins", () => {
  const stored = [
    { match: "claude-haiku-4-5", input: 10 },
    { match: "claude-*", input: 2 },
  ];
  const again = { match: "Claude-Haiku-4-5", input: 10 };
  assert.deepEqual(withPrice(stored, again, "claude-haiku-4-5"), stored);
  const changed = { ...stored[0], output: 1 };
  assert.deepEqual(withPrice(stored, changed, "claude-haiku-4-5"), [stored[1], changed]);
});

test("a pattern takes the place of the model it was widened from, and of no other", () => {
  const stored = [
    { match: "claude-opus", input: 1 },
    { match: "claude-haiku", input: 2 },
  ];
  const pattern = { match: "claude-*", input: 3 };
  assert.deepEqual(withPrice(stored, pattern, "claude-opus"), [pattern, stored[1]]);
  assert.deepEqual(withPrice(stored, pattern, "gpt-5"), [pattern, ...stored]);
  const other = { match: "claude-sonnet", input: 3 };
  assert.deepEqual(withPrice(stored, other, "claude-opus"), [...stored, other]);
});

test("an empty field comes to the list's price under the entries before it", () => {
  const prices = [listed("claude-opus", "15", "75")];
  const before = [
    { match: "claude-*", output: 50 },
    { match: "gpt-*", input: 1 },
  ];
  assert.deepEqual(priceUnder("Claude-Opus", prices, before, 0.3), {
    input: 4.5,
    output: 15,
    "cache-read": 0.09,
    "cache-write": 1.125,
  });
  assert.equal(priceUnder("claude-*", prices, before), undefined);
  const unpriced = { ...prices[0], default: null };
  assert.deepEqual(priceUnder("claude-opus", [unpriced], before), { output: 50 });
});

test("a cache rate that the list does not name follows the input, also one just typed", () => {
  const list = { input: "10", output: "20", cache_read: "1", cache_write: null };
  const prices = [{ ...listed("gpt-5", "10", "20"), default: list }];
  const under = priceUnder("gpt-5", prices, [], 0.5);
  assert.deepEqual(under, { input: 5, output: 10, "cache-read": 0.5 });
  assert.equal(emptyField("cache-write", under, null), 5);
  assert.equal(emptyField("cache-write", under, 4), 4);
  assert.equal(emptyField("cache-write", under, 0), 0);
  assert.equal(emptyField("cache-read", under, 4), 0.5);
  assert.equal(emptyField("output", {}, 4), undefined);
  const own = [{ match: "gpt-*", "cache-write": 10 }];
  assert.equal(priceUnder("gpt-5", prices, own)?.["cache-write"], 10);
  // One that the list names stays, also where it equals the input.
  const named = [{ ...prices[0], default: { ...list, cache_write: "10" } }];
  assert.equal(emptyField("cache-write", priceUnder("gpt-5", named, []) ?? {}, 4), 10);
});

test("a write is compared with the entries that the form was opened on", () => {
  const opened = [{ match: "gpt-5", input: 1 }];
  const next = withPrice(opened, { match: "gpt-5", input: 2 });
  const { before, next: written } = priceChange(opened, next);
  assert.deepEqual([before, written], [opened, next]);
  assert.equal(priceChange([], next).before, absent);
  assert.equal(priceChange(opened, []).next, absent);
});

test("a price shows whole dollars bare, else cents and every further decimal", () => {
  assert.deepEqual(
    ["3", "0", "0.5", "1.25", "0.0375", 1200].map((amount) => dollars(amount)),
    ["$3", "$0", "$0.50", "$1.25", "$0.0375", "$1,200"],
  );
});
