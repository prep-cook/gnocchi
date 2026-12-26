import assert from "node:assert/strict";
import { test } from "node:test";
import { accountsHref, findAccounts } from "./accountRows.ts";
import type { Credential } from "./api/credentials.ts";

const account = (email: string, note = "") =>
  ({ name: `${email}.json`, email, note }) as Credential;

test("the palette finds accounts by name, from two characters on and 8 at most", () => {
  const list = [
    account("Ada@studio.example", "bob's seat"),
    account("bob@studio.example"),
    ...Array.from({ length: 20 }, (_, i) => account(`seat-${i}@lab.example`)),
  ];
  const found = (search: string) => findAccounts(list, search).map((a) => a.email);
  assert.deepEqual(found("ada"), ["Ada@studio.example"]);
  assert.deepEqual(found("studio bob"), ["bob@studio.example"]);
  assert.deepEqual(found("a"), []);
  assert.deepEqual(found(" a "), []);
  assert.deepEqual(found(""), []);
  assert.equal(found("seat").length, 8);
});

test("an address keeps the search, the filter, the open row and the card to show", () => {
  assert.equal(accountsHref(), "#accounts");
  assert.equal(accountsHref({ q: "", state: "", open: "" }), "#accounts");
  assert.equal(accountsHref({ provider: "claude" }), "#accounts?provider=claude");
  assert.equal(
    accountsHref({ q: "a b", state: "act", open: "x/y.json" }),
    "#accounts?q=a+b&state=act&open=x%2Fy.json",
  );
});
