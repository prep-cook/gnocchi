import assert from "node:assert/strict";
import { test } from "node:test";
import { toRows } from "../../lib/accountRows.ts";
import { required } from "../../lib/api/credential.testSupport.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import type { Entry, Family } from "../../lib/providerGroups.ts";
import { drawnOf, headerState, itemsOf, limitOf, nextOf, paintedOf, type Item } from "./list.ts";

const account = (name: string, fields: Partial<Credential> = {}) =>
  ({
    ...required,
    id: name,
    name,
    auth_index: "",
    status: "active",
    ...fields,
  }) as Credential;
const rows = (...list: Credential[]) =>
  toRows(list, { limits: () => null, hasSource: () => false }, 0);
const cools = (minutes: number) =>
  ({
    cooldowns: [{ scope: "credential", retry_at: new Date(minutes * 60_000).toISOString() }],
  }) as Partial<Credential>;
const broken: Partial<Credential> = { status: "error", status_message: "HTTP 400" };

/** A group with one key, or with none, which needs a person. */
const entry = (name: string, fields: Partial<Entry> = {}, family: Family = "claude"): Entry => ({
  family,
  index: 0,
  group: { "@id": name },
  name,
  keys: [{ key: { "@id": "k" }, traffic: null }],
  traffic: null,
  isReported: true,
  ...fields,
});
const failing = (name: string) => entry(name, { keys: [] });
const names = (items: Item[]) => items.map((i) => (i.row ? i.row.name : i.entry.name));

test("problems come first: accounts, then failing key groups, then the rest in that order", () => {
  const list = rows(
    account("b-ready"),
    account("waits", cools(5)),
    account("broken", broken),
    account("a-ready"),
    account("off", { disabled: true }),
  );
  const groups = [entry("z-serves"), failing("no-keys"), entry("unread", { isReported: false })];
  assert.deepEqual(names(itemsOf(list, groups, {})), [
    "broken",
    "waits",
    "no-keys",
    "a-ready",
    "b-ready",
    "off",
    "z-serves",
    "unread",
  ]);
});

/** A group whose one key served and failed `failed` of 10 requests. */
const some = (name: string, failed: number) => {
  const traffic = { total: [10], failed: [failed], times: ["10:00-10:10"] };
  return entry(name, { keys: [{ key: { "@id": "k" }, traffic }], traffic });
};

test("key groups with failures stay in the first rows of a long card, after what waits", () => {
  const list = rows(
    ...Array.from({ length: 30 }, (_, i) => account(`ready-${i + 10}`)),
    account("waits", cools(5)),
    account("broken", broken),
  );
  const groups = [some("a-serves", 0), some("some-requests", 1), failing("no-keys")];
  const items = itemsOf(list, groups, {});
  assert.deepEqual(names(drawnOf(items, limitOf(0), [])).slice(0, 5), [
    "broken",
    "waits",
    "no-keys",
    "some-requests",
    "ready-10",
  ]);
  assert.equal(names(items).at(-1), "a-serves");
});

test("the search and the state filter leave only what matches", () => {
  const list = rows(
    account("broken", broken),
    account("ready"),
    account("off", { disabled: true }),
  );
  const off = entry("parked", { group: { "@id": "parked", disabled: true } });
  const groups = [entry("team"), off, failing("empty"), entry("unread", { isReported: false })];
  const shown = (state: "act" | "wait" | "serving" | "off") =>
    names(itemsOf(list, groups, { state })).sort();
  assert.deepEqual(shown("act"), ["broken", "empty"]);
  assert.deepEqual(shown("wait"), []);
  assert.deepEqual(shown("serving"), ["ready", "team"]);
  assert.deepEqual(shown("off"), ["off", "parked"]);
  assert.deepEqual(names(itemsOf(list, groups, { q: "team" })), ["team"]);
  assert.deepEqual(names(itemsOf(list, groups, { q: "claude ready" })), ["ready"]);
  assert.deepEqual(names(itemsOf(list, groups, { type: "key", state: "off" })), ["parked"]);
  assert.deepEqual(names(itemsOf(list, groups, { type: "account", state: "off" })), ["off"]);
});

test("a card draws 10 rows, then the rest, 50 at a time where more are left", () => {
  const items = itemsOf(
    rows(...Array.from({ length: 130 }, (_, i) => account(`seat-${i + 100}`))),
    [],
    {},
  );
  const drawn = (presses: number) => drawnOf(items, limitOf(presses), []).length;
  assert.deepEqual([drawn(0), drawn(1), drawn(2), drawn(3)], [10, 60, 110, 130]);
  assert.equal(nextOf(120), 50);
  assert.equal(nextOf(4), 4);
  assert.equal(drawnOf(items.slice(0, 8), limitOf(0), []).length, 8);
});

test("the open and the focused row are drawn wherever they are", () => {
  const items = itemsOf(
    rows(...Array.from({ length: 20 }, (_, i) => account(`seat-${i + 10}`))),
    [],
    {},
  );
  const held = [items[15].id, items[2].id, "gone", ""];
  assert.deepEqual(drawnOf(items, limitOf(0), held), [...items.slice(0, 10), items[15]]);
});

test("the first paint holds the rows in view and the open one, wherever it is", () => {
  const drawn = [false, false, false, true].map((isOpen, id) => ({ id, isOpen }));
  assert.deepEqual(paintedOf(drawn, 2), [drawn[0], drawn[1], drawn[3]]);
  // A card below the window has no row in view.
  assert.deepEqual(paintedOf(drawn, -3), [drawn[3]]);
});

test("a header checkbox speaks for every row the card lists, and for no other", () => {
  const list = ["a", "b", "claude:team"];
  const picked = (...indexes: number[]) => new Set(indexes.map((i) => list[i]));
  assert.equal(headerState(list, picked()), false);
  assert.equal(headerState(list, picked(1)), "indeterminate");
  assert.equal(headerState(list, picked(0, 1, 2)), true);
  assert.equal(headerState(list.slice(0, 1), picked(0, 2)), true);
  assert.equal(headerState(list.slice(1, 2), picked(0, 2)), false);
  assert.equal(headerState([], picked(0)), false);
});
