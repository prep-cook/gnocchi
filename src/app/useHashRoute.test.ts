import assert from "node:assert/strict";
import { test } from "node:test";

// The module reads the address when it loads, and writes it as a browser does.
const editorHash = "#accounts?open=settings&key=routing";
const location = {
  href: "http://cpa.test/management.html",
  hash: editorHash,
  pathname: "/",
  search: "",
};
const history = {
  state: null as unknown,
  replaceState: (state: unknown, _: string, url?: string) => {
    history.state = state;
    if (url) location.hash = url.slice(url.indexOf("#"));
  },
};
Object.assign(globalThis, { location, history });
const { closedBy, dirty, discard, sync } = await import("./useHashRoute.ts");
const { parseHash } = await import("./routes.ts");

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
  const alone = new Map([[settings, "open"]]);
  assert.deepEqual(closedBy(alone, false, { open: "settings" }, {}), [settings]);
  assert.deepEqual(closedBy(forms, false, open, { ...open, section: "logs" }), []);
});

test("another page or row closes the page's own form and every dialog it does not keep", () => {
  assert.deepEqual(closedBy(forms, true, open, {}), [settings, editor, fields]);
  assert.deepEqual(closedBy(forms, true, open, open), [fields]);
});

test("a page with the same key does not keep the editor of a dialog that closes", () => {
  const from = { open: "settings", key: "client" };
  assert.deepEqual(closedBy(forms, true, from, { key: "client" }), [settings, editor, fields]);
  assert.deepEqual(closedBy(new Map([[editor, "key"]]), true, from, { key: "client" }), [editor]);
});

test("Discard gives up the form that closes and keeps asking about the one that stays", () => {
  dirty.set(settings, "open").set(editor, "key");
  const target = "#accounts?open=settings";
  // A new navigation: its entry carries no position.
  history.state = null;
  location.hash = target;
  sync();
  assert.equal(location.hash, editorHash, "held back");
  assert.deepEqual([...dirty.keys()], [settings, editor]);
  discard();
  assert.equal(location.hash, target);
  assert.deepEqual([...dirty.keys()], [settings]);
  dirty.clear();
});

test("the search of an address is read up to 200 characters, on every page", () => {
  const long = "a".repeat(500);
  for (const page of ["accounts", "models"])
    assert.equal(parseHash(`#${page}?q=${long}`).params.q, "a".repeat(200));
  assert.equal(parseHash("#accounts?q=ada+team").params.q, "ada team");
});
