import assert from "node:assert/strict";
import { test } from "node:test";
import { itemsOf, withHeld } from "./windowed.ts";

const keys = ["a", "b", "c", "d", "e", "f", "g"];

test("a held row is drawn outside the view, with a spacer on each side of it", () => {
  const drawn = withHeld([0, 1, 2], keys, ["e", "gone", "b"]);
  assert.deepEqual(drawn, [0, 1, 2, 4]);
  // Ten high each, under a toolbar of 100.
  const placed = drawn.map((index) => ({ index, start: 100 + index * 10, end: 110 + index * 10 }));
  const drawnFrom = (from: number) =>
    itemsOf(keys, keys, placed.slice(from), { top: 100, size: 70 }).map((i) => i.row ?? i.height);
  assert.deepEqual(drawnFrom(0), ["a", "b", "c", 10, "e", 20]);
  assert.deepEqual(drawnFrom(3), [40, "e", 20]);
});

test("a thousand rows cost the table only those in view", () => {
  const many = Array.from({ length: 1000 }, (_, i) => `${i}`);
  const drawn = Array.from({ length: 30 }, (_, i) => ({
    index: 500 + i,
    start: 45 * (500 + i),
    end: 45 * (501 + i),
  }));
  const items = itemsOf(many, many, drawn, { top: 0, size: 45_000 });
  assert.equal(items.length, 32);
  assert.equal(
    items.filter((i) => !i.row).reduce((sum, i) => sum + i.height, 0),
    45 * 970,
  );
});
