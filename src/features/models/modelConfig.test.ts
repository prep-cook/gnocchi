import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aliasProblems,
  aliasStart,
  inStepOrder,
  matchesQuery,
  modelRows,
  modelStepOf,
  readAliases,
  readList,
  retarget,
  ruleRows,
  signedIn,
  stateOf,
  takesAlias,
  upstreamName,
  type Alias,
  type AliasTarget,
  type ModelRow,
} from "./modelConfig.ts";

test("readList reads a stored null and a missing key as the empty list", () => {
  const config = {
    oauth: { "model-alias": { claude: null, codex: [{ name: "a", alias: "b" }] } },
  };
  assert.deepEqual(readList(config, "model-alias", "claude"), []);
  assert.deepEqual(readList(config, "model-alias", "codex"), [{ name: "a", alias: "b" }]);
  assert.deepEqual(readList(config, "model-alias", "kimi"), []);
  assert.deepEqual(readList(config, "excluded-models", "claude"), []);
  assert.deepEqual(readList({ oauth: null }, "model-alias", "claude"), []);
  assert.deepEqual(readList({}, "model-alias", "claude"), []);
  assert.deepEqual(readAliases(config, "codex"), [{ name: "a", alias: "b" }]);
  const gemini = { oauth: { "model-alias": { gemini: [{ name: "a", alias: "b" }] } } };
  assert.deepEqual(readAliases(gemini, "gemini"), []);
});

test("an alias entry without a name or an alias is left out, as the server ignores it", () => {
  const whole = { name: "a", alias: "b" };
  const list = [{ name: "a" }, { alias: "b" }, { name: "a", alias: " " }, whole];
  const read = readAliases({ oauth: { "model-alias": { codex: list } } }, "codex");
  assert.deepEqual(read, [whole]);
  assert.equal(modelRows("codex", [{ id: "a" }], read, [])[0].id, "b");
});

test("aliasProblems follows the server: required, same as upstream, taken, all ignoring case", () => {
  const list = [{ name: "m", alias: " Sonnet " }];
  assert.deepEqual(aliasProblems("", "", list), { name: "required", alias: "required" });
  assert.deepEqual(aliasProblems("x", "sonnet", list), { name: undefined, alias: "duplicate" });
  assert.deepEqual(aliasProblems("x", "SONNET", list), { name: undefined, alias: "duplicate" });
  assert.deepEqual(aliasProblems("Claude-X", "claude-x", list), { name: undefined, alias: "same" });
  assert.deepEqual(aliasProblems("a", "m", list), { name: undefined, alias: undefined });
  assert.deepEqual(aliasProblems("", "free", list), { name: "required", alias: undefined });
});

test("modelRows reads either limit spelling, its aliases and the pattern that hides it", () => {
  const base = { object: "model", created: 0, owned_by: "x", type: "x" };
  const [opus, gemini] = modelRows(
    "claude",
    [
      { ...base, id: "Claude-3-Opus", context_length: 200_000, max_completion_tokens: 64_000 },
      { ...base, id: "g", display_name: "G", input_token_limit: 1_048_576 },
    ],
    [
      { name: " claude-3-opus ", alias: "opus", fork: true },
      { name: "g", alias: "gee", fork: true },
    ],
    ["*-preview", "CLAUDE-3-*"],
  );
  assert.deepEqual(opus, {
    key: "claude/Claude-3-Opus",
    channel: "claude",
    id: "Claude-3-Opus",
    name: "",
    context: 200_000,
    output: 64_000,
    aliases: ["opus"],
    excludedBy: "CLAUDE-3-*",
  });
  assert.equal(gemini.name, "G");
  assert.equal(gemini.excludedBy, undefined);
});

test("a model goes by the alias that replaces its name, and stays priced and excluded by the name", () => {
  const list: Alias[] = [
    { name: "Sonnet-5", alias: " mid " },
    { name: "sonnet-5", alias: "work" },
  ];
  const rowOf = (aliases: Alias[], isKept?: (id: string) => boolean) =>
    modelRows("claude", [{ id: "sonnet-5" }], aliases, ["sonnet-*"], isKept)[0];
  const replaced = rowOf(list);
  assert.deepEqual([replaced.id, replaced.aliases], ["mid", ["work"]]);
  assert.deepEqual([replaced.key, replaced.bareId], ["claude/sonnet-5", "sonnet-5"]);
  assert.equal(upstreamName(replaced), "sonnet-5");
  assert.equal(replaced.excludedBy, "sonnet-*");

  // One fork keeps the name for all, and so does a key group that serves it.
  const both = ["sonnet-5", ["mid", "work"], undefined];
  const forked = rowOf([list[0], { ...list[1], fork: true }]);
  const kept = rowOf(list, (id) => id === "sonnet-5");
  for (const { id, aliases, upstream } of [forked, kept])
    assert.deepEqual([id, aliases, upstream], both);
  // The server drops an alias that is the name itself.
  assert.deepEqual(rowOf([{ name: "sonnet-5", alias: "SONNET-5" }]).id, "sonnet-5");
});

test("ruleRows keeps each entry's stored index, and a key that outlives a removal above it", () => {
  const alias = { name: "m", alias: "a", fork: true };
  const rows = ruleRows("codex", [alias], ["x", "y"]);
  assert.deepEqual(
    rows.map((r) => r.confirmed),
    [alias, "x", "y"],
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.index, r.pattern, r.alias]),
    [
      ["alias", 0, "m", "a"],
      ["excluded", 0, "x", undefined],
      ["excluded", 1, "y", undefined],
    ],
  );
  assert.equal(ruleRows("codex", [], ["y"])[0]?.key, rows[2]?.key);
});

test("matchesQuery looks at every text, ignoring case and outer spaces", () => {
  assert.equal(matchesQuery(["claude-opus", "Opus Four"], "  OPUS "), true);
  assert.equal(matchesQuery(["claude-opus", undefined], "four"), false);
  assert.equal(matchesQuery([], "  "), true);
});

test("an alias is offered for the families that have a signed-in account", () => {
  assert.equal(signedIn(undefined), undefined);
  const usable = signedIn([{ provider: "codex" }, { provider: "anthropic" }] as never[]);
  assert.deepEqual([...(usable ?? [])], ["codex", "claude"]);
  const only = new Set(["codex"]);
  assert.equal(aliasStart({ channel: "claude" }, only), "codex");
  // A row's own family stays, and the form says why it cannot be used.
  assert.equal(aliasStart({ channel: "claude", model: "m" }, only), "claude");
  assert.equal(aliasStart({ channel: "claude" }, undefined), "claude");
  assert.equal(aliasStart({ channel: "claude" }, new Set()), "claude");
  // Keys alone serve `gemini`: it takes no alias, whatever signed in.
  assert.equal(aliasStart({ channel: "gemini" }, new Set(["gemini", "codex"])), "codex");
  assert.equal(aliasStart({ channel: "gemini" }, undefined), "claude");
});

test("an API key stored as an account file is not a signed-in account", () => {
  const usable = signedIn([
    { provider: "claude", account_type: "api_key" },
    { provider: "codex", account_type: "oauth" },
    { provider: "vertex" },
  ] as never[]);
  assert.deepEqual([...(usable ?? [])], ["codex", "vertex"]);
});

test("the alias form keeps the provider a model was typed under", () => {
  const empty: AliasTarget = { model: "" };
  // Until something is typed the provider may still follow the accounts.
  assert.equal(retarget(empty, "claude", { model: " " }).channel, undefined);
  const typed = retarget(empty, "claude", { model: "m" });
  assert.deepEqual(typed, { channel: "claude", model: "m" });
  // Taking the model away does not hand the choice back, nor does a later default change it.
  assert.equal(retarget(typed, "codex", { model: "" }).channel, "claude");
  assert.equal(retarget(typed, "codex", { model: "n" }).channel, "claude");
});

test("a new provider in the alias form drops the model", () => {
  const typed: AliasTarget = { channel: "claude", model: "m" };
  assert.deepEqual(retarget(typed, "claude", { channel: "codex" }), {
    channel: "codex",
    model: "",
  });
  // One that a row opened the form with was never typed, and goes too.
  assert.equal(retarget({ model: "m" }, "claude", { channel: "codex" }).model, "");
  assert.deepEqual(retarget(typed, "claude", { channel: "claude" }), typed);
});

test("the alias form saves nothing while the accounts load, and any family when they cannot be read", () => {
  assert.equal(takesAlias("claude", undefined, true), false);
  assert.equal(takesAlias("claude", undefined, false), true);
  assert.equal(takesAlias("claude", new Set(["codex"]), false), false);
  assert.equal(takesAlias("codex", new Set(["codex"]), false), true);
});

const row = (id: string, more: Partial<ModelRow> = {}): ModelRow => ({
  key: `claude/${id}`,
  channel: "claude",
  id,
  name: "",
  context: 0,
  output: 0,
  aliases: [],
  ...more,
});
const down = { why: "off", to: "why", href: "#accounts?provider=claude" } as const;
const none = { why: "none", to: "connect", href: "#accounts?open=connect" } as const;

test("a model nothing can serve needs a look, unless the operator excluded it everywhere", () => {
  assert.equal(modelStepOf(row("a")), "available");
  assert.equal(modelStepOf(row("a", { down })), "down");
  assert.equal(modelStepOf(row("a", { down, excludedBy: "a" })), "excluded");
  assert.equal(modelStepOf(row("a", { excludedBy: "a", isPartial: true })), "partlyExcluded");
  assert.equal(modelStepOf(row("a", { down, excludedBy: "a", isPartial: true })), "down");
});

test("a model of a provider that was never connected is no task, so it is listed last", () => {
  assert.equal(modelStepOf(row("a", { down: none })), "unconnected");
  assert.equal(modelStepOf(row("a", { down: none, excludedBy: "a" })), "excluded");
  const unlisted = {
    why: "unlisted",
    to: "why",
    href: "#accounts?provider=claude",
  } as const;
  assert.equal(modelStepOf(row("a", { down: unlisted })), "unlisted");
  const hidden = row("hidden", { excludedBy: "h*" });
  const limited = row("limited", { down: unlisted });
  const rows = [row("none", { down: none }), limited, hidden, row("off", { down }), row("ok")];
  assert.deepEqual(
    inStepOrder(rows).map((r) => r.id),
    ["off", "ok", "hidden", "limited", "none"],
  );
});

test("only a model that a person has to put right is marked for attention", () => {
  const state = (why: "act" | "wait" | "off") => stateOf(row("a", { down: { ...down, why } }));
  assert.deepEqual([state("act"), state("wait"), state("off")], ["attention", "waiting", "off"]);
  assert.equal(stateOf(row("a")), "ready");
  assert.equal(stateOf(row("a", { excludedBy: "a" })), "off");
  assert.equal(stateOf(row("a", { excludedBy: "a", isPartial: true })), "info");
});
