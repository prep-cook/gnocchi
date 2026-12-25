import { strict as assert } from "node:assert";
import { test } from "node:test";
import { exportName, importCounts } from "./backup.ts";

const provider = (...ids: string[]) => ({
  ord: 0,
  spec: { type: "claude", keys: ids.map((id) => ({ "@id": id, "api-key": "$secret" })) },
});

test("an import's counts: added, changed, removed, and the keys a changed provider loses", () => {
  const changes = [
    { kind: "client-key", id: "new", before: null, after: { ord: 0, spec: {} } },
    { kind: "setting", id: "routing", before: { spec: 1 }, after: { spec: 2 } },
    { kind: "provider", id: "team", before: provider("a", "b"), after: provider("b", "c") },
    { kind: "router", id: "gone", before: { spec: {} }, after: null },
  ];
  assert.deepEqual(importCounts(changes), { added: 1, changed: 2, removed: 1, lostKeys: 1 });
  assert.deepEqual(importCounts([]), { added: 0, changed: 0, removed: 0, lostKeys: 0 });
});

test("an export is named with the local date", () => {
  assert.equal(exportName(new Date(2026, 0, 5, 23)), "cooker-config-2026-01-05.json");
});
