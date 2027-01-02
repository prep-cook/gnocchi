import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeServer } from "../../lib/api/fakeServer.testSupport.ts";
import { rowsOf, type Rule } from "./rules.ts";
fakeServer();
const { ConfigChangedError } = await import("../../lib/api/config.ts");
const { ANY, draftOf, OWN, paramsOf, savedRules } = await import("./edit.ts");

const line = (id: number, path: string, value = "") => ({ id, path, value });
const configOf = (payload: Record<string, unknown[]>) => ({ requests: { payload } });
const ruleOf = (name: string): Rule => ({ models: [{ name }], params: { x: 1 } });
const rowOf = (config: ReturnType<typeof configOf>, key: string) => {
  const row = rowsOf(config).find((each) => each.key === key);
  assert.ok(row, key);
  return row;
};

test("the lines of the form become an object of values, or a filter's list of paths", () => {
  const lines = [line(0, " max_tokens ", "32000"), line(3, "thinking.type", "enabled")];
  const params = { max_tokens: 32000, "thinking.type": "enabled" };
  assert.deepEqual(paramsOf("default", lines), params);
  assert.deepEqual(paramsOf("override", lines), params);
  assert.deepEqual(paramsOf("filter", lines), ["max_tokens", "thinking.type"]);
});

test("a raw rule keeps each value as the text of its JSON", () => {
  const lines = [line(0, "a", '{"b": 1}'), line(1, "c", "high")];
  assert.deepEqual(paramsOf("override-raw", lines), { a: '{"b": 1}', c: '"high"' });
});

test("a new rule goes to the end of its action's list", () => {
  const draft = { ...draftOf(), lines: [line(0, "x", "1")] };
  const config = configOf({ default: [ruleOf("a")] });
  assert.deepEqual(savedRules(config, draft), { default: [ruleOf("a"), ruleOf("*")] });
});

test("a rule saved as it was opened is stored as it was", () => {
  const conditions = { headers: { "user-agent": "cli*" }, match: [{ stream: true }] };
  const params = {
    text: "high",
    number: 0.5,
    spelled: "32000",
    lines: "a\nb",
    none: null,
    object: { type: "enabled", list: [1, "a"] },
  };
  const mixed = [{ name: "a", protocol: "openai" }, { name: "b" }, { name: "b", protocol: "meta" }];
  const config = configOf({
    override: [
      { models: [{ name: "*", "from-protocol": "claude", ...conditions }], params, note: "kept" },
      { models: mixed, params },
      { models: [{ name: "a", protocol: "openai-response" }], params },
    ],
    "default-raw": [{ models: [{ name: "a" }], params: { a: '{"b": 1}', c: '"high"' } }],
    filter: [{ models: [{ name: "a" }], params: ["x", "y"] }],
  });
  for (const row of rowsOf(config)) {
    const stored = config.requests.payload[row.kind];
    assert.deepEqual(savedRules(config, draftOf(row), row), { [row.kind]: stored }, row.key);
  }
});

test("an edited rule keeps its place and what the form does not show", () => {
  const held = { headers: { "user-agent": "cli*" } };
  const b = { name: "b", protocol: "claude", ...held };
  const config = configOf({
    override: [ruleOf("a"), { models: [b], params: { x: 1 }, note: 1 }, ruleOf("c")],
  });
  const row = rowOf(config, "override:1");
  const draft = { ...draftOf(row), names: ["b", "d"], lines: [line(0, "x", "2")] };
  assert.deepEqual(savedRules(config, draft, row), {
    override: [
      ruleOf("a"),
      { models: [b, { name: "d", protocol: "claude" }], params: { x: 2 }, note: 1 },
      ruleOf("c"),
    ],
  });
  const modelsWith = (protocol: string) =>
    savedRules(config, { ...draft, protocol }, row).override?.[1].models;
  assert.deepEqual(modelsWith(ANY), [{ name: "b", ...held }, { name: "d" }]);
  assert.deepEqual(modelsWith("gemini"), [
    { name: "b", protocol: "gemini", ...held },
    { name: "d", protocol: "gemini" },
  ]);
});

test("models of different protocols keep their own until one is chosen for all", () => {
  const models = [{ name: "a", protocol: "openai" }, { name: "b" }];
  const config = configOf({ filter: [{ models, params: ["x"] }] });
  const row = rowOf(config, "filter:0");
  const draft = draftOf(row);
  assert.equal(draft.protocol, OWN);
  assert.deepEqual(savedRules(config, { ...draft, protocol: "meta" }, row).filter?.[0].models, [
    { name: "a", protocol: "meta" },
    { name: "b", protocol: "meta" },
  ]);
});

test("a rule of another action moves to the end of that action's list", () => {
  const models = [{ name: "b", exist: ["y"] }];
  const moved = { models, params: { x: { b: 1 } } };
  const config = configOf({ default: [moved, ruleOf("c")], override: [ruleOf("a")] });
  const row = rowOf(config, "default:0");
  assert.deepEqual(savedRules(config, { ...draftOf(row), action: "override" }, row), {
    default: [ruleOf("c")],
    override: [ruleOf("a"), moved],
  });
});

test("a raw rule of another action stays raw, with its text as it is", () => {
  // More digits than a number holds here.
  const moved = { models: [{ name: "b" }], params: { limit: "9007199254740993" } };
  const config = configOf({ "default-raw": [moved], override: [ruleOf("a")] });
  const row = rowOf(config, "default-raw:0");
  assert.deepEqual(savedRules(config, { ...draftOf(row), action: "override" }, row), {
    "default-raw": [],
    "override-raw": [moved],
  });
});

const nameless = { "from-protocol": "claude", exist: ["user"] };
const every = { name: "*", ...nameless };
/** The models stored for a rule that held `models`, once the form has made `change`. */
const modelsAfter = (models: unknown, change: Partial<ReturnType<typeof draftOf>>) => {
  const config = configOf({ override: [{ models, params: { x: 1 } }] });
  const row = rowOf(config, "override:0");
  return savedRules(config, { ...draftOf(row), ...change }, row).override?.[0].models;
};

test("models that the form did not change are stored as they were", () => {
  const lines = [line(0, "x", "2")];
  for (const models of [[nameless], [every], [nameless, { name: "a" }], [], null])
    assert.deepEqual(modelsAfter(models, { lines }), models);
  const config = configOf({ override: [{ params: { x: 1 } }] });
  const row = rowOf(config, "override:0");
  const saved = savedRules(config, { ...draftOf(row), lines }, row);
  assert.deepEqual(saved, { override: [{ params: { x: 2 } }] });
});

test("a name takes over the conditions of the entry that it replaces", () => {
  const taken = ["a", "b"].map((name) => ({ ...nameless, name }));
  assert.deepEqual(modelsAfter([every], { names: ["a", "b"] }), taken);
  const a = { ...nameless, name: "a" };
  assert.deepEqual(modelsAfter([a], { names: ["b"] }), [{ ...nameless, name: "b" }]);
  // Beside the entry for every model, a name is a model of its own.
  assert.deepEqual(modelsAfter([every], { names: ["*", "a"] }), [every, { name: "a" }]);
});

test("an entry without a name stays when the names or the protocol change", () => {
  const a = { name: "a", exist: ["y"] };
  const b = { name: "b" };
  assert.deepEqual(modelsAfter([nameless], { names: ["b"] }), [nameless, b]);
  assert.deepEqual(modelsAfter([nameless, a], { names: ["a", "b"] }), [nameless, a, b]);
  const meta = { ...nameless, protocol: "meta" };
  assert.deepEqual(modelsAfter([nameless], { protocol: "meta" }), [meta]);
});

test("only emptying a field that had names chooses every model", () => {
  const a = { name: "a" };
  const all = { name: "*" };
  assert.deepEqual(modelsAfter([a], { names: [] }), [all]);
  assert.deepEqual(modelsAfter([nameless, a], { names: [] }), [nameless, all]);
  assert.deepEqual(modelsAfter([every, a], { names: [] }), [every]);
});

test("a line that was not changed keeps its stored value and path", () => {
  const models = [{ name: "a" }];
  const raw = { none: null, number: 5, quoted: '"32000"', bare: "true", " spaced": "1", x: "1" };
  const plain = { quoted: "32000", none: null, x: 1 };
  const config = configOf({
    "default-raw": [{ models, params: raw }],
    default: [{ models, params: plain }],
  });
  const after = (key: string) => {
    const row = rowOf(config, key);
    const draft = draftOf(row);
    const lines = draft.lines.map((each) => (each.path === "x" ? { ...each, value: "2" } : each));
    return savedRules(config, { ...draft, lines }, row)[row.kind]?.[0].params;
  };
  assert.deepEqual(after("default-raw:0"), { ...raw, x: "2" });
  assert.deepEqual(after("default:0"), { ...plain, x: 2 });
});

test("a rule whose params are null opens as an empty one and keeps them", () => {
  const config = configOf({ override: [{ models: [{ name: "a" }], params: null }] });
  const row = rowOf(config, "override:0");
  const draft = draftOf(row);
  assert.deepEqual(draft.lines, [line(0, "")]);
  const saved = savedRules(config, { ...draft, names: ["b"] }, row);
  assert.deepEqual(saved, { override: [{ models: [{ name: "b" }], params: null }] });
});

test("an edit refuses a rule that is no longer the one the form was opened on", () => {
  const row = rowOf(configOf({ override: [ruleOf("a"), ruleOf("b")] }), "override:1");
  for (const override of [[ruleOf("b")], [ruleOf("b"), ruleOf("a")]])
    assert.throws(() => savedRules(configOf({ override }), draftOf(row), row), ConfigChangedError);
});
