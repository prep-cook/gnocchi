import assert from "node:assert/strict";
import { test } from "node:test";
import { toRows } from "../../lib/accountRows.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import { byStep, type Step } from "../../lib/triage.ts";
import { entriesOf, itemsOf, whereIs, withHeld, type Entry } from "./entries.ts";

const account = (id: string, fields: Partial<Credential> = {}) =>
  ({ id, name: id, auth_index: "", status: "active", ...fields }) as Credential;
const groupsOf = (...list: Credential[]) =>
  byStep(toRows(list, { limits: () => null, isLive: () => false, hasSource: () => false }, 0));
const shown = (entries: Entry[]) =>
  entries.map((e) => (e.kind === "group" ? `${e.step} ${e.count}` : e.row.id));

const groups = groupsOf(
  account("a"),
  account("b"),
  account("broken", { status: "error", status_message: "boom" }),
  account("off", { disabled: true }),
);

test("each group with accounts has a header before them, and arrow keys skip the headers", () => {
  const { entries, accountsAt } = entriesOf(groups, new Set());
  assert.deepEqual(shown(entries), ["act 1", "broken", "serving 2", "a", "b", "off 1", "off"]);
  assert.deepEqual(accountsAt, [1, 3, 4, 6]);
  assert.ok(entries.every((e, i) => e.index === i));
  assert.deepEqual(
    accountsAt.map((at) => {
      const entry = entries[at];
      return entry.kind === "account" && entry.order;
    }),
    [0, 1, 2, 3],
  );
});

test("a folded group keeps its header and count, and stands for the accounts inside", () => {
  const folded = new Set<Step>(["serving"]);
  const { entries, accountsAt } = entriesOf(groups, folded);
  assert.deepEqual(shown(entries), ["act 1", "broken", "serving 2", "off 1", "off"]);
  assert.deepEqual(accountsAt, [1, 4]);
  assert.deepEqual(whereIs("off", entries, groups), { index: 4 });
  assert.deepEqual(whereIs("b", entries, groups), { index: 2, step: "serving" });
  assert.equal(whereIs("gone", entries, groups), null);
});

test("a thousand accounts give a row each and one header per group", () => {
  const many = groupsOf(
    ...Array.from({ length: 1000 }, (_, i) => account(`a${i}`, { disabled: i % 2 === 0 })),
  );
  const { entries, accountsAt } = entriesOf(many, new Set());
  assert.equal(entries.length, 1002);
  assert.equal(accountsAt.length, 1000);
  assert.equal(new Set(entries.map((e) => e.key)).size, 1002);
});

test("a held account is drawn outside the view, with a spacer on each side of it", () => {
  const { entries } = entriesOf(groups, new Set());
  const drawn = withHeld([0, 1, 2], entries, ["b", "a-gone", "broken"]);
  assert.deepEqual(drawn, [0, 1, 2, 4]);
  // Ten high each, under a toolbar of 100.
  const placed = drawn.map((index) => ({ index, start: 100 + index * 10, end: 110 + index * 10 }));
  const drawnFrom = (from: number) =>
    itemsOf(entries, placed.slice(from), 100, 70).map((i) =>
      i.kind === "spacer" ? i.height : i.index,
    );
  assert.deepEqual(drawnFrom(0), [0, 1, 2, 10, 4, 20]);
  assert.deepEqual(drawnFrom(3), [40, 4, 20]);
});

test("a held account in a folded group is not drawn", () => {
  const { entries } = entriesOf(groups, new Set<Step>(["serving"]));
  assert.deepEqual(withHeld([0], entries, ["b"]), [0]);
});
