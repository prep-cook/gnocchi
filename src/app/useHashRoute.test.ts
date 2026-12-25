import assert from "node:assert/strict";
import { test } from "node:test";

// The module reads the address when it loads.
Object.assign(globalThis, {
  location: { href: "http://cpa.test/management.html", hash: "", pathname: "/", search: "" },
  history: { state: null, replaceState: () => undefined },
});
const { closedBy } = await import("./useHashRoute.ts");

const settings = Symbol("settings");
const editor = Symbol("editor");
const fields = Symbol("fields");
const forms = new Map([
  [settings, "open"],
  [editor, "key"],
  [fields, undefined],
]);
const open = { open: "settings", key: "routing" };

test("leaving an editor closes that editor alone, not the settings or the page under it", () => {
  assert.deepEqual(closedBy(forms, false, open, { open: "settings" }), [editor]);
  assert.deepEqual(closedBy(forms, false, { open: "settings" }, {}), [settings]);
  assert.deepEqual(closedBy(forms, false, open, { ...open, section: "logs" }), []);
});

test("another page or row closes the page's own form and every dialog it does not keep", () => {
  assert.deepEqual(closedBy(forms, true, open, {}), [settings, editor, fields]);
  assert.deepEqual(closedBy(forms, true, open, open), [fields]);
});
