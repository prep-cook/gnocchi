import assert from "node:assert/strict";
import { test } from "node:test";
import { keyName, keyProblem, keysMatching } from "./clientKeys.ts";

test("a client key is called by its name and masked key, or by the masked key alone", () => {
  assert.equal(keyName({ description: "laptop", masked_key: "…9f2a" }), "laptop · …9f2a");
  assert.equal(keyName({ description: " ", masked_key: "…9f2a" }), "…9f2a");
});

test("the client key search finds names and masked keys, every word of it", () => {
  const keys = [
    { id: "a", description: "Work laptop", masked_key: "…9f2a" },
    { id: "b", description: "CI", masked_key: "…0c31" },
    { id: "c", masked_key: "…77aa" },
  ];
  const found = (search: string) => keysMatching(keys, search).map((key) => key.id);
  assert.deepEqual(found(""), ["a", "b", "c"]);
  assert.deepEqual(found("laptop WORK"), ["a"]);
  assert.deepEqual(found("0c31"), ["b"]);
  assert.deepEqual(found("77"), ["c"]);
  assert.deepEqual(found("laptop ci"), []);
});

test("a key that is empty, masked or has spaces is refused before it is sent", () => {
  assert.equal(keyProblem(""), "required");
  assert.equal(keyProblem("$secret"), "required");
  assert.equal(keyProblem("a b"), "spaces");
  assert.equal(keyProblem("a\tb"), "spaces");
  assert.equal(keyProblem("sk-abc"), null);
});
