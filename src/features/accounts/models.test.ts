import { strict as assert } from "node:assert";
import { test } from "node:test";
import { modelsShown } from "./models.ts";

test("the served models come first, and a search finds a name in any casing", () => {
  const b = { id: "gpt-b", excluded: false };
  const old = { id: "GPT-4", excluded: true };
  const a = { id: "o-a", excluded: false };
  assert.deepEqual(modelsShown([b, old, a], ""), [b, a, old]);
  assert.deepEqual(modelsShown([old, a, b], " Gpt "), [b, old]);
});
