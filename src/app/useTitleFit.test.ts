import assert from "node:assert/strict";
import { test } from "node:test";
import { fitOf, fits } from "./useTitleFit.ts";

const widths = (...entries: [0 | 1 | 2, number][]) => new Map(entries);

test("the title row gives up its buttons first and the full label last", () => {
  const needed = widths([fits.buttons, 400], [fits.menu, 300], [fits.short, 200]);
  assert.equal(fitOf(400, fits.buttons, needed), fits.buttons);
  assert.equal(fitOf(399, fits.buttons, needed), fits.menu);
  assert.equal(fitOf(299, fits.buttons, needed), fits.short);
  // Nothing is left to give up: the title is cut, and the row stays one line.
  assert.equal(fitOf(100, fits.buttons, needed), fits.short);
});

test("a phone keeps the menu however wide the row is", () => {
  assert.equal(fitOf(1000, fits.menu, widths([fits.menu, 300])), fits.menu);
});

test("a form that was not drawn yet is tried before a smaller one", () => {
  assert.equal(fitOf(300, fits.buttons, widths()), fits.buttons);
  assert.equal(fitOf(300, fits.buttons, widths([fits.buttons, 400])), fits.menu);
});
