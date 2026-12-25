import { strict as assert } from "node:assert";
import { test } from "node:test";
import { entriesOf } from "../../lib/providerGroups.ts";
import { compatRows } from "./compat.ts";

const good = [{ auth_index: "good" }];
const group = (name: string, fields: Record<string, unknown> = {}) => ({
  "@id": name,
  name,
  "base-url": "https://example.invalid/v1",
  keys: good,
  ...fields,
});
const entriesFor = (...groups: unknown[]) =>
  entriesOf({ "api-keys": { "openai-compatibility": groups } }, {}, String).flatMap(
    ([, list]) => list,
  );
const served = () => false;

test("each group's listed models stand under its name, by what clients ask for", () => {
  const models = [
    { name: "big", alias: "b" },
    { name: "big", alias: "b2" },
    { name: "small" },
    { alias: "only" },
    { name: " " },
  ];
  const rows = compatRows(entriesFor(group("lab", { models }), group("none")), served);
  assert.deepEqual(
    rows.map((r) => [r.key, r.groupName, r.id, r.upstream, r.down]),
    [
      ["group:lab/b", "lab", "b", "big", undefined],
      ["group:lab/b2", "lab", "b2", "big", undefined],
      ["group:lab/small", "lab", "small", undefined, undefined],
      ["group:lab/only", "lab", "only", undefined, undefined],
    ],
  );
});

test("a model is down with its group, unless another source serves what clients ask for", () => {
  const models = [{ name: "big", alias: "b" }];
  const entries = entriesFor(
    group("off", { models, disabled: true }),
    group("bare", { models, keys: [] }),
  );
  const down = compatRows(entries, served).map((r) => r.down?.why);
  assert.deepEqual(down, ["off", "act"]);
  // The server registers the alias in place of the name.
  assert.deepEqual(
    compatRows(entries, (id) => id === "b").map((r) => r.down),
    [undefined, undefined],
  );
  assert.deepEqual(
    compatRows(entries, undefined).map((r) => r.down),
    [undefined, undefined],
  );
});

test("a group the server leaves out for want of a base URL has no rows", () => {
  const entries = entriesFor(group("nowhere", { "base-url": "", models: [{ name: "m" }] }));
  assert.deepEqual(compatRows(entries, served), []);
});
