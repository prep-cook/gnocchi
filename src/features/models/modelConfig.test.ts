import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aliasProblems,
  aliasStart,
  kilo,
  matchesQuery,
  modelRows,
  modelStepOf,
  newAlias,
  pageItems,
  pageOf,
  readList,
  retarget,
  ruleRows,
  signedIn,
  takesAlias,
  wildcard,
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
});

test("an alias sets fork only when the original is kept", () => {
  assert.deepEqual(newAlias("m", "a", true), { name: "m", alias: "a", fork: true });
  assert.deepEqual(newAlias("m", "a", false), { name: "m", alias: "a" });
});

test("aliasProblems follows the server: required, same as upstream, taken, all ignoring case", () => {
  const list = [newAlias("m", " Sonnet ", false)];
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
    [newAlias(" claude-3-opus ", "opus", false), newAlias("g", "gee", true)],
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
  assert.equal(kilo(gemini.context), "1M");
  assert.equal(kilo(gemini.output), null);
  assert.equal(kilo(512), "512");
});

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

test("ruleRows keeps each entry's stored index", () => {
  const rows = ruleRows("codex", [newAlias("m", "a", true)], ["x", "y"]);
  assert.deepEqual(
    rows.map((r) => r.confirmed),
    [newAlias("m", "a", true), "x", "y"],
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.index, r.pattern, r.alias, r.fork]),
    [
      ["alias", 0, "m", "a", true],
      ["excluded", 0, "x", undefined, undefined],
      ["excluded", 1, "y", undefined, undefined],
    ],
  );
});

test("matchesQuery looks at every text, ignoring case and outer spaces", () => {
  assert.equal(matchesQuery(["claude-opus", "Opus Four"], "  OPUS "), true);
  assert.equal(matchesQuery(["claude-opus", undefined], "four"), false);
  assert.equal(matchesQuery([], "  "), true);
});

test("pageOf clamps the page and slices 20 rows", () => {
  const rows = Array.from({ length: 45 }, (_, i) => i);
  assert.deepEqual(pageOf(rows, 3), { page: 3, rows: [40, 41, 42, 43, 44] });
  assert.equal(pageOf(rows, 9).page, 3);
  assert.equal(pageOf(rows, Number.NaN).page, 1);
  assert.deepEqual(pageOf([], 2), { page: 1, rows: [] });
});

test("token counts read the same in every language", async () => {
  const { setLocale } = await import("../../lib/i18n.ts");
  try {
    assert.equal(kilo(1500), "1.5K");
    assert.equal(kilo(1_048_576), "1M");
    setLocale("zh-CN");
    assert.equal(kilo(200_000), "200K");
  } finally {
    setLocale("en");
  }
});

test("an alias is offered for the families that have a signed-in account", () => {
  assert.equal(signedIn(undefined), undefined);
  const usable = signedIn([{ provider: "codex" }, { type: "anthropic" }] as never[]);
  assert.deepEqual([...(usable ?? [])], ["codex", "claude"]);
  const only = new Set(["codex"]);
  assert.equal(aliasStart({ channel: "claude" }, only), "codex");
  // A row's own family stays, and the form says why it cannot be used.
  assert.equal(aliasStart({ channel: "claude", model: "m" }, only), "claude");
  assert.equal(aliasStart({ channel: "claude" }, undefined), "claude");
  assert.equal(aliasStart({ channel: "claude" }, new Set()), "claude");
});

test("an API key stored as an account file is not a signed-in account", () => {
  const usable = signedIn([
    { provider: "claude", account_type: "api_key" },
    { provider: "codex", account_type: "oauth" },
    { provider: "vertex" },
  ] as never[]);
  assert.deepEqual([...(usable ?? [])], ["codex", "vertex"]);
});

test("the alias form keeps the provider a model was chosen under", () => {
  const empty: AliasTarget = { picked: null, typed: "", resets: 0 };
  const model = { id: "m", label: "m" };
  // Until something is chosen the provider may still follow the accounts.
  assert.equal(retarget(empty, "claude", { typed: "" }).channel, undefined);
  assert.equal(retarget(empty, "claude", { picked: null }).channel, undefined);
  const picked = retarget(empty, "claude", { picked: model });
  assert.deepEqual(picked, { channel: "claude", picked: model, typed: "", resets: 0 });
  assert.equal(retarget(empty, "claude", { typed: "m" }).channel, "claude");
  // Taking the model away does not hand the choice back, nor does a later default change it.
  assert.equal(retarget(picked, "codex", { picked: null }).channel, "claude");
  assert.equal(retarget(picked, "codex", { typed: "n" }).channel, "claude");
});

test("a new provider in the alias form drops the picked and the typed model", () => {
  const chosen: AliasTarget = {
    channel: "claude",
    picked: { id: "m", label: "m" },
    typed: "m",
    resets: 0,
  };
  assert.deepEqual(retarget(chosen, "claude", { channel: "codex" }), {
    channel: "codex",
    picked: null,
    typed: "",
    resets: 1,
  });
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
  const unlisted = { why: "unlisted", to: "why", href: "#accounts?view=providers" } as const;
  assert.equal(modelStepOf(row("a", { down: unlisted })), "unlisted");
  const hidden = row("hidden", { excludedBy: "h*" });
  const limited = row("limited", { down: unlisted });
  const rows = [row("none", { down: none }), limited, hidden, row("off", { down })];
  const listed = pageItems(rows, 1, new Set()).items.flatMap((i) =>
    i.kind === "model" ? [i.row.id] : [],
  );
  assert.deepEqual(listed, ["off", "hidden", "limited", "none"]);
});

test("the models are listed by group, each page under the headers of the rows it has", () => {
  const rows = [
    row("hidden", { excludedBy: "h*" }),
    ...Array.from({ length: 21 }, (_, i) => row(`m${i}`)),
    row("dead", { down }),
  ];
  const brief = (page: number, folded: Parameters<typeof pageItems>[2] = new Set()) => {
    const { items, total } = pageItems(rows, page, folded);
    const heads = items.flatMap((i) => (i.kind === "step" ? [`${i.step} ${i.count}`] : []));
    return { heads, models: items.length - heads.length, total };
  };
  assert.deepEqual(brief(1), { heads: ["down 1", "available 21"], models: 20, total: 23 });
  assert.deepEqual(brief(2), { heads: ["available 21", "excluded 1"], models: 3, total: 23 });
  // A folded group keeps its header, on the one page where its rows would start.
  const isFolded = new Set(["available"] as const);
  const heads = ["down 1", "available 21", "excluded 1"];
  assert.deepEqual(brief(1, isFolded), { heads, models: 2, total: 2 });
  const all = new Set(["down", "available", "excluded"] as const);
  assert.deepEqual(brief(1, all), { heads, models: 0, total: 0 });
  const [first] = pageItems(rows, 1, new Set()).items.slice(1);
  assert.equal(first?.key, "claude/dead");
});
