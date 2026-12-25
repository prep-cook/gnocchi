import assert from "node:assert/strict";
import { test } from "node:test";
import { focusAfter } from "./rowFocus.ts";

test("focus goes to the next row that is still shown, else to the search field", () => {
  const before = ["a", "b", "c", "d"];
  assert.equal(focusAfter(before, ["a", "c", "d"], "b"), "c");
  // The next row left with it, and the row itself may show again in another group.
  assert.equal(focusAfter(before, ["a", "d", "b"], "b"), "d");
  assert.equal(focusAfter(before, ["a", "b", "c"], "d"), undefined);
  assert.equal(focusAfter(before, [], "a"), undefined);
});
