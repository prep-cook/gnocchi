import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Entry } from "../../lib/providerGroups.ts";
import { isUnused } from "./summary.ts";

test("unused: neither an account nor a provider key group", () => {
  assert.equal(isUnused([], []), true);
  assert.equal(isUnused([{}], []), false);
  assert.equal(isUnused([], [{} as Entry]), false);
});
