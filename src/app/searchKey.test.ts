import { strict as assert } from "node:assert";
import { test } from "node:test";
import { opensSearch } from "./searchKey.ts";

const press = {
  key: "/",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  isComposing: false,
  keyCode: 191,
  defaultPrevented: false,
};
const field = { closest: () => ({}) as Element };
const button = { closest: () => null };

test("the key alone opens the search, wherever no text is typed", () => {
  assert.equal(opensSearch(press, button, false), true);
  assert.equal(opensSearch(press, null, false), true);
  assert.equal(opensSearch({ ...press, key: "k" }, button, false), false);
});

test("not while typing in a field or with a dialog open", () => {
  assert.equal(opensSearch(press, field, false), false);
  assert.equal(opensSearch(press, button, true), false);
});

test("not with a modifier, while an IME composes, or once something else took the key", () => {
  for (const more of [
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { isComposing: true },
    { keyCode: 229 },
    { defaultPrevented: true },
  ])
    assert.equal(opensSearch({ ...press, ...more }, button, false), false, JSON.stringify(more));
});
