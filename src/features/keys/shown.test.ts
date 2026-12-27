import { strict as assert } from "node:assert";
import { test } from "node:test";
import { SHOWN_MS, showFor } from "./shown.ts";

test("a key shown in full is masked again after five minutes, counted from its last showing", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let shown: Record<string, { key: string } | undefined> = {};
  const update = (change: (was: typeof shown) => typeof shown) => void (shown = change(shown));
  assert.equal(SHOWN_MS, 300_000);
  showFor(update, "a", { key: "sk-a" });
  t.mock.timers.tick(SHOWN_MS - 1);
  assert.deepEqual(shown.a, { key: "sk-a" });
  t.mock.timers.tick(1);
  assert.equal(shown.a, undefined);
  // Hidden and shown again: the first showing's time does not cut the second one short.
  showFor(update, "a", { key: "sk-a" });
  t.mock.timers.tick(60_000);
  showFor<{ key: string }>(update, "a", undefined);
  assert.equal(shown.a, undefined);
  showFor(update, "a", { key: "sk-a" });
  t.mock.timers.tick(SHOWN_MS - 60_000);
  assert.deepEqual(shown.a, { key: "sk-a" });
  t.mock.timers.tick(60_000);
  assert.equal(shown.a, undefined);
});
