import assert from "node:assert/strict";
import { test } from "node:test";
import { newKeyProblem } from "./managementKey.ts";

test("a management key that the browser could not send back is refused", () => {
  assert.equal(newKeyProblem("Aa1!~-key", "Aa1!~-key"), null);
  assert.equal(newKeyProblem("k".repeat(72), "k".repeat(72)), null);
  // The server takes all that follows the scheme, so spaces inside are part of the key.
  assert.equal(newKeyProblem("two  words", "two  words"), null);
  assert.deepEqual(newKeyProblem("", ""), { field: "key", problem: "required" });
  for (const key of [" key", "key ", "   ", "a\tb", "schlüssel", "金鑰", "k".repeat(73), "$secret"])
    assert.deepEqual(newKeyProblem(key, key), { field: "key", problem: "invalid" }, key);
  assert.deepEqual(newKeyProblem("first", "second"), { field: "again", problem: "mismatch" });
});

test("a key that the server would store as a finished hash is refused", () => {
  for (const key of ["$2a$10$abc", "$2b$typed", "$2y$typed"])
    assert.deepEqual(newKeyProblem(key, key), { field: "key", problem: "hash" }, key);
  assert.equal(newKeyProblem("$2x$typed", "$2x$typed"), null);
});
