import assert from "node:assert/strict";
import { test } from "node:test";
import { twoLineWidth } from "./titleWidth.ts";

/** Ten for every character, spaces included. */
const widthOf = (from: number, to: number) => (to - from) * 10;

test("a title takes two lines at its spaces, so no word is cut", () => {
  // "Provider " above "keys".
  assert.equal(twoLineWidth("Provider keys", widthOf), 90);
  assert.equal(twoLineWidth("Models", widthOf), 60);
});

test("a Chinese title stays on one line, so no word of it is cut", () => {
  assert.equal(twoLineWidth("請求內容規則", widthOf), 60);
  assert.equal(twoLineWidth("供應商金鑰", widthOf), 50);
  assert.equal(twoLineWidth("", widthOf), 0);
});
