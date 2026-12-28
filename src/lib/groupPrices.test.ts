import assert from "node:assert/strict";
import { test } from "node:test";
import { applyDraft, draftErrors, draftOf, rebaseDraft } from "./groupDraft.ts";
import {
  groupPricesErrors,
  groupPricesOf,
  newPriceLine,
  priceUnderLine,
  storedGroupPrices,
} from "./groupPrices.ts";
import { draftOfPrice, emptyField } from "./ownPrices.ts";

const prices = { multiplier: 0.3, models: [{ match: "m1", input: 1, output: 0 }] };
const group = () => ({
  "@id": "a",
  name: "relay",
  "base-url": "https://a.example/v1",
  models: [{ name: "m1" }],
  keys: [{ "@id": "k", "api-key": "$secret" }],
  prices,
});

test("a group's prices are read, written back and left out where the form names none", () => {
  assert.deepEqual(storedGroupPrices(groupPricesOf(prices)), prices);
  assert.equal(storedGroupPrices(groupPricesOf(undefined)), undefined);
  assert.deepEqual(storedGroupPrices({ multiplier: 0, lines: [newPriceLine()] }), {
    multiplier: 0,
  });
  const was = draftOf(group());
  const none = { ...was, prices: { multiplier: null, lines: [] } };
  assert.equal("prices" in applyDraft(group(), was, none), false);
});

test("an untouched price follows the server, and a changed one stays", () => {
  const was = draftOf(group());
  const theirs = { ...group(), prices: { multiplier: 0.5 } };
  assert.deepEqual(rebaseDraft(group(), theirs, was).prices, groupPricesOf(theirs.prices));
  const typed = { ...was, prices: { multiplier: 2, lines: [] } };
  const rebased = rebaseDraft(group(), theirs, typed);
  assert.deepEqual(applyDraft(theirs, draftOf(theirs), rebased).prices, { multiplier: 2 });
});

test("a multiplier out of range, and a line without its model or price, keep the form open", () => {
  const line = { ...newPriceLine(), match: "m1" };
  const unnamed = { ...newPriceLine(), price: { ...draftOfPrice(), input: -1 } };
  const wrong = { multiplier: 1001, lines: [line, unnamed, newPriceLine()] };
  assert.deepEqual(groupPricesErrors(wrong), {
    multiplier: true,
    lines: [
      { match: undefined, price: "required", wrong: [] },
      { match: true, price: undefined, wrong: ["input"] },
      { wrong: [] },
    ],
  });
  assert.ok(draftErrors({ ...draftOf(group()), prices: wrong }, true, group()).prices);
  assert.equal(groupPricesErrors({ multiplier: 1000, lines: [newPriceLine()] }), undefined);
});

test("an empty field of a line comes to the multiplied price under the lines before it", () => {
  const served = [
    {
      provider: "codex",
      key_group: "a",
      model: "gpt-5",
      price: null,
      origin: "list" as const,
      default: { input: "10", output: "20", cache_read: "1", cache_write: null },
      multiplier: "0.3",
    },
  ];
  const own = [{ match: "gpt-*", output: 40 }];
  const form = groupPricesOf({
    multiplier: 0.3,
    models: [
      { match: "gpt-*", input: 7 },
      { match: "gpt-5", "cache-read": 1 },
    ],
  });
  // The list names no cache write, so that field follows the input of the line before.
  const under = { input: 7, output: 12, "cache-read": 0.3 };
  assert.deepEqual(priceUnderLine(form, 1, served, own), under);
  assert.equal(emptyField("cache-write", under, null), 7);
  assert.equal(priceUnderLine(form, 0, served, own), undefined);
});
