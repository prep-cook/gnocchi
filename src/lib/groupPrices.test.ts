import assert from "node:assert/strict";
import { test } from "node:test";
import { applyDraft, draftErrors, draftOf, rebaseDraft } from "./groupDraft.ts";
import {
  groupPricesErrors,
  groupPricesOf,
  newPriceLine,
  priceUnderLine,
  rebaseGroupPrices,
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

/**
 * What the form stores after `theirs` was saved while it held `typed`, opened on `from`. A line of
 * `typed` is the one that `from` has at its place, and those of `added` are new.
 */
const mergedPrices = (from: object, theirs: object, typed: object, added: object[] = []) => {
  const now = { ...group(), prices: theirs };
  const { multiplier, lines } = groupPricesOf(typed);
  const own = groupPricesOf({ models: added }).lines.map((line) => ({
    ...line,
    row: newPriceLine().row,
  }));
  const draft = { ...draftOf(group()), prices: { multiplier, lines: [...lines, ...own] } };
  const rebased = rebaseDraft({ ...group(), prices: from }, now, draft);
  return applyDraft(now, draftOf(now), rebased).prices;
};

test("a changed multiplier keeps the prices that someone else saved", () => {
  const theirs = { ...prices, models: [...prices.models, { match: "m2", output: 7 }] };
  assert.deepEqual(mergedPrices(prices, theirs, { ...prices, multiplier: 2 }), {
    ...theirs,
    multiplier: 2,
  });
});

test("price lines are merged by their match, and one that both changed stays as typed", () => {
  const line = (match: string, input: number) => ({ match, input });
  const from = { models: [line("a", 1), line("b", 1), line("c", 1), line("d", 1), line("e", 1)] };
  // They changed a, c and e, dropped d and added f; the form changed B and c, dropped e and added g.
  const theirs = {
    multiplier: 0.5,
    models: [line("a", 2), line("b", 1), line("c", 2), line("e", 2), line("f", 2)],
  };
  const typed = { models: [line("a", 1), line("B", 3), line("c", 3), line("d", 1)] };
  assert.deepEqual(mergedPrices(from, theirs, typed, [line("g", 3)]), {
    multiplier: 0.5,
    models: [line("a", 2), line("b", 3), line("c", 3), line("e", 2), line("f", 2), line("g", 3)],
  });
});

test("a line that only the form has stays before the ones it was before", () => {
  const model = { match: "gpt-5", input: 2 };
  const from = { models: [{ match: "gpt-*", input: 1 }, model] };
  const typed = { models: [{ match: "gpt-5*", input: 1 }, model] };
  assert.deepEqual(mergedPrices(from, { ...from, multiplier: 2 }, typed), {
    ...typed,
    multiplier: 2,
  });
});

test("a changed line keeps its place before the ones that someone else added", () => {
  const line = (match: string, input: number) => ({ match, input });
  const mini = line("gpt-5-mini", 2);
  const from = { models: [line("a", 1), line("gpt-5", 1)] };
  const typed = { models: [line("a", 1), line("gpt-5*", 1)] };
  const own = { models: [line("a", 1), line("gpt-5*", 1), mini] };
  const merged = (theirs: object[]) => mergedPrices(from, { models: theirs }, typed);
  assert.deepEqual(merged([...from.models, mini]), own);
  assert.deepEqual(merged([line("a", 1), mini]), own, "they removed the line");
  assert.deepEqual(
    merged([line("a", 1), line("gpt-5", 4), mini]),
    { models: [line("a", 1), line("gpt-5*", 1), line("gpt-5", 4), mini] },
    "they changed the line, which comes back",
  );
  const wildcard = { models: [line("gpt-5*", 1)] };
  assert.deepEqual(
    mergedPrices(wildcard, { models: [mini] }, { models: [line("gpt-5*", 3)] }),
    { models: [line("gpt-5*", 3), mini] },
    "a new price for a line that they removed",
  );
});

test("a renamed line keeps its place in a second conflict too", () => {
  const line = (match: string) => ({ match, input: 1 });
  const from = groupPricesOf({ models: [line("gpt-5")] });
  const draft = groupPricesOf({ models: [line("gpt-5*")] });
  const first = groupPricesOf({ multiplier: 2, models: [line("gpt-5")] });
  const second = groupPricesOf({ multiplier: 2, models: [line("gpt-5"), line("gpt-5-mini")] });
  const rebased = rebaseGroupPrices(first, second, rebaseGroupPrices(from, first, draft));
  assert.deepEqual(storedGroupPrices(rebased)?.models, [line("gpt-5*"), line("gpt-5-mini")]);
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
