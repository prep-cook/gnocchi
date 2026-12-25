import assert from "node:assert/strict";
import { test } from "node:test";
import { keyName, keyProblem } from "./clientKeys.ts";

test("a client key is named by its label and masked key, and by its place without them", () => {
  const id = "0123456789abcdef";
  assert.equal(keyName({ id, label: "laptop", masked_key: "sk-…9f2a" }, 0), "laptop · sk-…9f2a");
  assert.equal(keyName({ id, masked_key: "sk-…9f2a" }, 0), "sk-…9f2a");
  assert.equal(keyName({ id, label: " " }, 1), "Key 2 (01234567)");
});

test("a key that is empty, masked or has spaces is refused before it is sent", () => {
  assert.equal(keyProblem(""), "required");
  assert.equal(keyProblem("$secret"), "required");
  assert.equal(keyProblem("a b"), "spaces");
  assert.equal(keyProblem("a\tb"), "spaces");
  assert.equal(keyProblem("sk-abc"), null);
});
