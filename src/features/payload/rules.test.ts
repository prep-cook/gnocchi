import assert from "node:assert/strict";
import { test } from "node:test";
import { label } from "../../lib/credentials.ts";
import {
  fieldsOf,
  keyWithout,
  lineErrors,
  protocols,
  rowsOf,
  rulesOf,
  survivorOf,
  valueOf,
  type Rule,
} from "./rules.ts";

const line = (id: number, path: string, value = "") => ({ id, path, value });
const rule = (name: string, params: Rule["params"] = { x: 1 }): Rule => ({
  models: [{ name }],
  params,
});
const configOf = (payload: Record<string, Rule[]>) => ({ requests: { payload } });

test("a rule can name every protocol the server sends upstream, each by its own words", () => {
  const known = ["antigravity", "claude", "codex", "devin", "gemini", "interactions", "meta"];
  assert.deepEqual([...protocols].sort(), [...known, "openai", "responses"]);
  const words = protocols.map(label);
  assert.equal(new Set(words).size, protocols.length);
  words.forEach((word, i) => assert.notEqual(word, protocols[i]));
});

test("a value that is JSON goes out as that value and anything else as text", () => {
  for (const [typed, value] of [
    ["32000", 32000],
    ["-0.7", -0.7],
    [" 1 ", 1],
    ["true", true],
    ["false", false],
    ["null", null],
    ['[1, "a"]', [1, "a"]],
    ['{"type": "enabled"}', { type: "enabled" }],
    ['"32000"', "32000"],
    ["medium", "medium"],
    ["True", "True"],
    ["{type: enabled}", "{type: enabled}"],
    ["", ""],
  ] as const)
    assert.deepEqual(valueOf(typed), value, typed);
});

test("an empty path and a repeated one are errors at their own line", () => {
  const errors = lineErrors([line(0, "user"), line(1, " "), line(2, "metadata"), line(5, "user ")]);
  assert.deepEqual(
    [...errors],
    [
      [1, "empty"],
      [5, "repeated"],
    ],
  );
  assert.equal(lineErrors([line(0, "a"), line(1, "a.b")]).size, 0);
});

test("a config without rules, or without the kind, has none", () => {
  assert.deepEqual(rulesOf({}, "default"), []);
  assert.deepEqual(rulesOf(configOf({ override: [rule("a")] }), "default"), []);
  assert.deepEqual(rowsOf({}), []);
});

test("rows keep the order the rules are applied in and name their place", () => {
  const rows = rowsOf(
    configOf({ filter: [rule("a", ["user"])], override: [rule("b"), rule("a"), rule("b")] }),
  );
  assert.deepEqual(
    rows.map((row) => [row.key, row.rule.models?.[0].name]),
    [
      ["override:0", "b"],
      ["override:1", "a"],
      ["override:2", "b"],
      ["filter:0", "a"],
    ],
  );
});

test("fieldsOf names an object's paths and a filter's entries", () => {
  assert.deepEqual(fieldsOf(rule("a", { a: 1, "b.c": 2 })), ["a", "b.c"]);
  assert.deepEqual(fieldsOf(rule("a", ["a", "b"])), ["a", "b"]);
  assert.deepEqual(fieldsOf({ models: [{ name: "*" }] }), []);
});

test("the open rule is still found when another one has left its list", () => {
  const [a, b, c, d] = rowsOf(
    configOf({ override: [rule("a"), rule("b"), rule("c")], filter: [rule("d", ["x"])] }),
  );
  assert.equal(keyWithout(b, b), undefined);
  assert.equal(keyWithout(undefined, b), undefined);
  assert.equal(keyWithout(a, b), "override:0");
  assert.equal(keyWithout(c, b), "override:1");
  assert.equal(keyWithout(d, b), "filter:0");
});

test("after a removal the focus goes to the next rule of the kind, then to any", () => {
  const rows = rowsOf(configOf({ default: [rule("a")], override: [rule("b"), rule("c")] }));
  assert.equal(survivorOf(rows, { kind: "override", index: 0 }), "override:0");
  assert.equal(survivorOf(rows, { kind: "override", index: 2 }), "override:1");
  assert.equal(survivorOf(rows, { kind: "filter", index: 0 }), "default:0");
  assert.equal(survivorOf([], { kind: "filter", index: 0 }), undefined);
});
