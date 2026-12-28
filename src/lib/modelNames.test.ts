import assert from "node:assert/strict";
import { test } from "node:test";
import { modelChoices, pastedNames, wildcard, withNames } from "./modelNames.ts";

test("wildcard matches as the server does", () => {
  for (const [p, v, ok] of [
    ["a*c", "abc", true],
    ["a*c", "ab", false],
    ["*", "x", true],
    ["a**b", "ab", true],
    ["x", "x", true],
    ["*mid*", "a-mid-b", true],
    ["a*b*c", "acb", false],
    ["", "", false],
  ] as const)
    assert.equal(wildcard(p, v), ok, `${p} ${v}`);
});

test("a name is added once in any casing, without blanks around it", () => {
  assert.deepEqual(withNames([], [" Claude-* ", "claude-*", "", "  ", "o3"]), ["Claude-*", "o3"]);
  assert.deepEqual(withNames(["o3"], ["O3", "gpt-5"]), ["o3", "gpt-5"]);
});

test("names typed in one go are separated by commas of either width", () => {
  assert.deepEqual(withNames(["m0"], ["m1, m2 = two，m3"]), ["m0", "m1", "m2 = two", "m3"]);
});

test("a paste is parted by lines, commas and white space, and an alias stays with its name", () => {
  assert.deepEqual(pastedNames("m1\r\nm2 m3\tm4, m5，m6\n\n"), [
    "m1",
    "m2",
    "m3",
    "m4",
    "m5",
    "m6",
  ]);
  assert.deepEqual(pastedNames(" m1 = one\nm2=two m3 = three, m4"), [
    "m1 = one",
    "m2=two",
    "m3 = three",
    "m4",
  ]);
  // A line without its alias is not joined with the next.
  assert.deepEqual(pastedNames("m1 =\nm2"), ["m1 =", "m2"]);
  assert.deepEqual(pastedNames(" \n, "), []);
});

test("names the field already holds stay as they are stored", () => {
  assert.deepEqual(withNames(["GPT-5", "gpt-5"], []), ["GPT-5", "gpt-5"]);
});

test("the model field offers what was typed first, spelled as served where it is one", () => {
  const served = ["GPT-5-mini", "gpt-5", "claude-x"];
  assert.deepEqual(modelChoices(served, ""), served);
  assert.deepEqual(modelChoices(served, " gpt-5 "), ["gpt-5", "GPT-5-mini"]);
  assert.deepEqual(modelChoices(served, "Claude-X"), ["claude-x"]);
  assert.deepEqual(modelChoices(served, "gpt"), ["gpt", "GPT-5-mini", "gpt-5"]);
  assert.deepEqual(modelChoices(served, "claude-*"), ["claude-*"]);
});
