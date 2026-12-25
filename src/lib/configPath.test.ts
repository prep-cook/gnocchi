import { strict as assert } from "node:assert";
import { test } from "node:test";
import { equal } from "./compare.ts";
import { absent, configPath, isSwitchOff, storedValue } from "./configPath.ts";

test("config paths stay literal in JSON and reject empty or traversal segments", () => {
  for (const path of ["", "/oauth", "oauth/", "oauth//key", "oauth/../key", "a/./b", "a\\b"])
    assert.throws(() => configPath(path), /Invalid configuration path/);
  assert.equal(configPath("routing/aliases/my alias"), "routing/aliases/my alias");
  assert.equal(configPath("routing/aliases/百分比%"), "routing/aliases/百分比%");
});

test("stored values distinguish a missing key from null and ignore inherited properties", () => {
  assert.equal(storedValue({ access: { key: null } }, "access/key"), null);
  assert.equal(storedValue({ access: null }, "access/key"), absent);
  assert.equal(storedValue({}, "toString"), absent);
});

test("structural equality preserves order and distinguishes null from false", () => {
  assert.equal(equal({ b: null, a: [1, false] }, { a: [1, false], b: null }), true);
  assert.equal(equal({ a: [1, 2] }, { a: [2, 1] }), false);
  assert.equal(equal({ a: false }, { a: null }), false);
});

test("a switch that is unset or false is off, and unknown before the config is read", () => {
  const path = "observability/logs/logging-to-file";
  assert.equal(isSwitchOff(undefined, path), undefined);
  assert.equal(isSwitchOff({}, path), true);
  assert.equal(isSwitchOff({ observability: { logs: { "logging-to-file": false } } }, path), true);
  assert.equal(isSwitchOff({ observability: { logs: { "logging-to-file": true } } }, path), false);
});
