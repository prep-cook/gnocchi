import assert from "node:assert/strict";
import { test } from "node:test";
import { newGroup } from "../../lib/groupDraft.ts";
import {
  changeForm,
  draftOf,
  emptyForm,
  errorsOf,
  keyFamily,
  testedPlace,
  type KeyForm,
} from "./keyForm.ts";

const filled: KeyForm = {
  family: "openai-compatibility",
  name: "relay",
  baseUrl: "https://a.example/v1",
  secret: "sk-1",
  models: "m1\nm2 = two\nm3",
};

test("an OpenAI-compatible provider is stored with its models, renamed or not", () => {
  assert.deepEqual(errorsOf(filled), {});
  assert.deepEqual(newGroup(draftOf(filled)), {
    name: "relay",
    "base-url": "https://a.example/v1",
    models: [{ name: "m1" }, { name: "m2", alias: "two" }, { name: "m3" }],
    keys: [{ "api-key": "sk-1" }],
  });
});

test("a provider with its own address needs the key alone and stores no hidden field", () => {
  const claude: KeyForm = { ...filled, family: "claude", baseUrl: " ", models: "a b" };
  assert.deepEqual(errorsOf(claude), {});
  assert.deepEqual(newGroup(draftOf(claude)), { keys: [{ "api-key": "sk-1" }] });
  const own = { ...claude, baseUrl: "https://api.anthropic.com/" };
  assert.deepEqual(errorsOf(own), {});
  assert.equal("models" in newGroup(draftOf(own)), false);
  assert.deepEqual(errorsOf({ ...emptyForm, family: "claude" }), {
    keys: [{ secret: "required" }],
  });
});

test("a key at another address is stored with it and the models, needed where it lists none", () => {
  const claude: KeyForm = { ...filled, family: "claude", models: "m1\nm2" };
  assert.deepEqual(errorsOf(claude, true), {});
  assert.deepEqual(newGroup(draftOf(claude)), {
    "base-url": "https://a.example/v1",
    models: [{ name: "m1" }, { name: "m2" }],
    keys: [{ "api-key": "sk-1" }],
  });
  const unnamed = { ...claude, models: "" };
  assert.deepEqual(errorsOf(unnamed), {});
  assert.deepEqual(errorsOf(unnamed, true), { models: "required" });
  assert.deepEqual(errorsOf({ ...claude, baseUrl: "a.example" }), { baseUrl: "invalid" });
});

test("what a test found at an address holds with a slash at its end", () => {
  const claude: KeyForm = { ...filled, family: "claude", baseUrl: "https://a.example/anthropic" };
  const slashed = { ...claude, baseUrl: " https://a.example/anthropic// " };
  assert.equal(testedPlace(slashed), testedPlace(claude));
  assert.notEqual(testedPlace({ ...claude, baseUrl: "https://a.example" }), testedPlace(claude));
  assert.notEqual(testedPlace({ ...claude, family: "gemini" }), testedPlace(claude));
});

test("a Codex or xAI key is stored with an address, the provider's own where none was typed", () => {
  for (const [family, own] of [
    ["codex", "https://api.openai.com/v1"],
    ["xai", "https://api.x.ai/v1"],
  ] as const) {
    const form: KeyForm = { ...filled, family, models: "" };
    const empty = { ...form, baseUrl: " " };
    assert.deepEqual(errorsOf(empty), {});
    assert.equal(newGroup(draftOf(empty))["base-url"], own);
    assert.deepEqual(errorsOf(form), {});
    assert.deepEqual(newGroup(draftOf(form)), {
      "base-url": "https://a.example/v1",
      keys: [{ "api-key": "sk-1" }],
    });
  }
});

test("an OpenAI-compatible provider needs every field", () => {
  assert.deepEqual(errorsOf(emptyForm), {
    name: true,
    baseUrl: "required",
    models: "required",
    keys: [{ secret: "required" }],
  });
});

test("another provider starts with an empty form, so no secret or endpoint goes to it", () => {
  assert.deepEqual(changeForm(filled, { family: "claude" }), { ...emptyForm, family: "claude" });
  assert.deepEqual(changeForm(filled, { family: filled.family }), filled);
  assert.deepEqual(changeForm(filled, { secret: "sk-2" }), { ...filled, secret: "sk-2" });
});

test("the key form opens for a provider that has keys and no sign-in", () => {
  assert.equal(keyFamily("gemini"), "gemini");
  for (const other of ["claude", "vertex", "kimi", "nobody", undefined])
    assert.equal(keyFamily(other), undefined, other ?? "none");
});
