import assert from "node:assert/strict";
import { test } from "node:test";
import { tools } from "../../lib/toolSetup.ts";
import { proposedModel, toolFromParam, toolParam } from "./tool.ts";

test("every tool survives the round trip through the hash", () => {
  for (const tool of tools) assert.equal(toolFromParam(toolParam(tool)), tool);
});

test("the first tool leaves no value and an unknown value reads as the first tool", () => {
  assert.equal(toolParam(tools[0]), undefined);
  assert.equal(toolParam("Cursor"), "cursor");
  assert.equal(toolFromParam("sk-secret"), tools[0]);
  assert.equal(toolFromParam(undefined), tools[0]);
});

const chat = (id: string, owned_by: string, created?: number) => ({
  id,
  owned_by,
  created,
  context_length: 200_000,
});
const picture = {
  id: "picture",
  owned_by: "openai",
  created: 9,
  supportedOutputModalities: ["image"],
};
const mixed = [
  picture,
  chat("other", "group", 8),
  chat("claude-old", "anthropic", 1),
  chat("claude-new", "anthropic", 3),
  chat("gpt-old", "openai", 2),
  chat("gpt-new", "openai", 4),
];

test("a tool gets the newest model of its maker, and any other tool the first that can chat", () => {
  assert.equal(proposedModel(mixed, "Codex CLI"), "gpt-new");
  assert.equal(proposedModel(mixed, "OpenAI SDK"), "gpt-new");
  assert.equal(proposedModel(mixed, "Claude Code"), "claude-new");
  assert.equal(proposedModel(mixed, "Anthropic SDK"), "claude-new");
  assert.equal(proposedModel(mixed, "Cursor"), "other");
  assert.equal(proposedModel(mixed, "curl"), "other");
});

test("without creation times, and on equal ones, the maker's first in the list is taken", () => {
  for (const created of [undefined, 5]) {
    const models = [chat("a", "openai", created), chat("b", "openai", created)];
    assert.equal(proposedModel(models, "Codex CLI"), "a");
  }
});

test("a list without the maker's models gives the first that can chat", () => {
  const models = [picture, chat("first", "group"), chat("second", "group", 7)];
  assert.equal(proposedModel(models, "Claude Code"), "first");
});

test("a relay's models go by their names, as the group owns them", () => {
  const models = ["dall-e-3", "vendor/claude-sonnet", "vendor/gpt-main"].map((id) => ({
    id,
    owned_by: "relay",
  }));
  assert.equal(proposedModel(models, "Codex CLI"), "vendor/gpt-main");
  assert.equal(proposedModel(models, "Claude Code"), "vendor/claude-sonnet");
});

test("a model without limits comes after the maker's others", () => {
  const review = { id: "codex-review", owned_by: "openai", created: 9 };
  assert.equal(proposedModel([review, chat("gpt-main", "openai", 1)], "Codex CLI"), "gpt-main");
  assert.equal(proposedModel([review], "Codex CLI"), "codex-review");
});

test("a model that takes or answers no text is proposed only when there is no other", () => {
  const speech = { id: "gpt-speech", supportedInputModalities: ["audio"] };
  const text = { id: "text", supportedOutputModalities: ["TEXT", "IMAGE"] };
  assert.equal(proposedModel([picture, speech, text], "Codex CLI"), "text");
  assert.equal(proposedModel([picture, speech], "Codex CLI"), "picture");
});

test("an empty list proposes nothing", () => {
  assert.equal(proposedModel([], "Codex CLI"), "");
  assert.equal(proposedModel([], "curl"), "");
});
