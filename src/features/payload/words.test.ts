import assert from "node:assert/strict";
import { test } from "node:test";
import { fieldNames, modelNames, protocolsOf } from "./words.ts";

test("a rule that leaves out its models, a name or its params still says so in words", () => {
  assert.equal(modelNames({ models: [{ name: "a" }, { name: "b" }] }), "a, b");
  assert.equal(modelNames({ params: { x: 1 } }), "Unspecified model");
  assert.equal(modelNames({ models: [] }), "Unspecified model");
  assert.equal(modelNames({ models: [{ protocol: "openai" }] }), "Unspecified model");
  assert.equal(fieldNames({ models: [{ name: "*" }], params: ["a", "b"] }), "a, b");
  assert.equal(fieldNames({ models: [{ name: "*" }] }), "No fields");
  assert.deepEqual(protocolsOf([{ name: "a" }]), protocolsOf([{}]));
});
