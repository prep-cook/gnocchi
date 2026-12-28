import assert from "node:assert/strict";
import { test } from "node:test";
import { toRows } from "../../lib/accountRows.ts";
import type { Config } from "../../lib/api/config.ts";
import { required } from "../../lib/api/credential.testSupport.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import { entriesOf } from "../../lib/providerGroups.ts";
import {
  downModels,
  downOf,
  keyNames,
  otherProviders,
  servedList,
  wholeCatalogs,
} from "./serving.ts";

const now = Date.parse("2026-11-08T12:00:00Z");
const quota = { limits: () => null, hasSource: () => false };
const off = { disabled: true };
const broken = { status: "error", status_message: "boom" };
const cooling = {
  cooldowns: [
    {
      ...{ scope: "credential", reason: "quota", remaining_seconds: 60 },
      retry_at: new Date(now + 60_000).toISOString(),
    },
  ],
};
/** One account of each given state, all of one provider. */
const accounts = (provider: string, ...states: object[]) =>
  toRows(
    states.map((state, i) => {
      const own = { id: `${provider}${i}`, name: `${provider}${i}`, provider };
      return { ...required, ...own, status: "active", ...state } as unknown as Credential;
    }),
    quota,
    now,
  );

const config = (keys: object): Config => ({ "api-keys": keys });
const usageOf = (provider: string, success: number, failed: number) => ({
  [provider]: {
    k: { success, failed, cooldowns: [], recent_requests: [{ start: "t", success, failed }] },
  },
});
const entries = (keys: object, usage?: Parameters<typeof entriesOf>[1]) =>
  entriesOf(config(keys), usage, String).flatMap(([, groups]) => groups);
const oneKey = { "@id": "g", keys: [{ "@id": "k", auth_index: "k" }] };

test("a provider is down when none of its accounts and keys can serve, with the first reason", () => {
  const why = (...states: object[]) => downOf("claude", accounts("claude", ...states), [])?.why;
  assert.equal(why({}, off, broken), undefined);
  assert.equal(why(off, cooling, broken), "act");
  assert.equal(why(off, cooling), "wait");
  assert.equal(why(off), "off");
  assert.equal(why(), "none");
  // Another provider's account does not count.
  assert.equal(downOf("claude", accounts("codex", {}), [])?.why, "none");
});

test("the link goes to the accounts or keys that say why, else to where one is added", () => {
  const failing = entries({ claude: [oneKey] }, usageOf("claude", 1, 9));
  assert.deepEqual(downOf("claude", accounts("claude", off), failing), {
    ...{ why: "act", to: "why" },
    href: "#accounts?provider=claude",
  });
  assert.equal(downOf("claude", accounts("claude", off), [])?.href, "#accounts?provider=claude");
  assert.equal(downOf("meta", [], [])?.href, "#accounts?open=connect");
  assert.equal(downOf("gemini", [], [])?.href, "#accounts?open=connect&connect=gemini");
  // Nobody signs in to AI Studio on a page of the dashboard.
  assert.deepEqual(downOf("aistudio", [], []), { why: "none" });
});

test("keys that serve or that no usage report tells of keep a provider from being down", () => {
  const serves = entries({ claude: [oneKey] }, usageOf("claude", 9, 0));
  assert.equal(downOf("claude", [], serves), undefined);
  assert.equal(downOf("claude", [], entries({ claude: [oneKey] })), undefined);
  // Gemini and Interactions keys serve `gemini`; only an account serves `aistudio`.
  assert.equal(downOf("gemini", [], entries({ gemini: [oneKey] })), undefined);
  assert.equal(downOf("gemini", [], entries({ interactions: [oneKey] })), undefined);
  assert.equal(downOf("aistudio", [], entries({ gemini: [oneKey] }))?.why, "none");
  const switchedOff = entries({ claude: [{ ...oneKey, disabled: true }] });
  assert.equal(downOf("claude", [], switchedOff)?.why, "off");
});

test("a model is down when its own provider does not serve it, whoever else has its ID", () => {
  const catalogs: Record<string, string[]> = {
    ...{ claude: ["opus", "shared"], codex: ["gpt"], devin: ["Swe"] },
    ...{ antigravity: [], kimi: ["swe", "k2", "fast"], xai: [], meta: ["muse"] },
    ...{ vertex: ["pro"], aistudio: ["pro"] },
  };
  const compat = [{ ...oneKey, name: "lab", models: [{ name: "big", alias: "Muse" }] }];
  const sources = {
    accounts: [...accounts("codex", {}), ...accounts("devin", {}), ...accounts("claude", off)],
    entries: entries({ "openai-compatibility": compat }),
    idsOf: (provider: string) => catalogs[provider],
    aliasesOf: (channel: string) => (channel === "codex" ? [{ name: "gpt", alias: "fast" }] : []),
  };
  // Devin has a catalog of its own on the page, so a model of it has a row.
  assert.deepEqual(otherProviders(sources.accounts), []);
  const why = downModels(sources);
  assert.equal(why("devin", "Swe"), undefined);
  assert.equal(why("codex", "gpt"), undefined);
  assert.equal(why("claude", "opus")?.why, "off");
  assert.equal(why("kimi", "k2")?.why, "none");
  assert.equal(why("codex", "Fast"), undefined);
  // A devin account, a codex alias and an OpenAI-compatible group serve these IDs.
  assert.equal(why("kimi", "swe")?.why, "none");
  assert.equal(why("kimi", "fast")?.why, "none");
  assert.equal(why("meta", "muse")?.why, "none");
  // What a provider serves is not known without its list, so nothing of it is called down.
  const unread = { ...sources, idsOf: (p: string) => (p === "codex" ? undefined : catalogs[p]) };
  assert.equal(downModels(unread)("codex", "gpt"), undefined);
  // One that is down cannot serve, whatever its list says.
  const noClaude = { ...sources, idsOf: (p: string) => (p === "claude" ? undefined : catalogs[p]) };
  assert.equal(downModels(noClaude)("kimi", "k2")?.why, "none");
});

const claudeModels = ["claude-sonnet-4-5", "claude-haiku-4-5"];
const sonnetOnly = { ...oneKey, models: [{ name: "claude-sonnet-4-5" }] };

test("a listed model with an alias is served by the alias alone", () => {
  const aliased = { ...oneKey, models: [{ name: "claude-haiku-4-5", alias: "h" }] };
  assert.equal(claudeWhy("claude-haiku-4-5", [aliased])?.why, "unlisted");
  assert.equal(claudeWhy("h", [aliased]), undefined);
});
/** Why nothing serves a Claude model, with these key groups and accounts of Claude alone. */
const claudeWhy = (id: string, groups: object[], ...states: object[]) =>
  downModels({
    accounts: accounts("claude", ...states),
    entries: entries({ claude: groups }, usageOf("claude", 9, 0)),
    idsOf: (provider) => (provider === "claude" ? claudeModels : undefined),
    aliasesOf: () => [{ name: "claude-haiku-4-5", alias: "quick" }],
  })("claude", id);

test("a key with a model list serves that list only, one without it the whole catalog", () => {
  const unlisted = { why: "unlisted", to: "why", href: "#accounts?provider=claude" };
  assert.deepEqual(claudeWhy("claude-haiku-4-5", [sonnetOnly]), unlisted);
  assert.equal(claudeWhy("claude-sonnet-4-5", [sonnetOnly]), undefined);
  assert.equal(claudeWhy("claude-haiku-4-5", [{ ...oneKey, models: [] }]), undefined);
  assert.equal(claudeWhy("claude-haiku-4-5", [oneKey]), undefined);
  assert.equal(claudeWhy("claude-haiku-4-5", [sonnetOnly], {}), undefined);
  const aliased = { ...oneKey, models: [{ name: "upstream-name", alias: "Claude-Haiku-4-5" }] };
  assert.equal(claudeWhy("claude-haiku-4-5", [aliased]), undefined);
  // An account's alias is not served by a key.
  assert.equal(claudeWhy("quick", [sonnetOnly])?.why, "unlisted");
  assert.equal(claudeWhy("quick", [sonnetOnly], {}), undefined);
});

test("a source that would serve a model the working key leaves out says why it does not", () => {
  assert.equal(claudeWhy("claude-haiku-4-5", [sonnetOnly], broken)?.why, "act");
  assert.equal(claudeWhy("claude-haiku-4-5", [sonnetOnly], cooling)?.why, "wait");
  // Switched off on purpose, while a key works: the key's list is what leaves it out.
  assert.equal(claudeWhy("claude-haiku-4-5", [sonnetOnly], off)?.why, "unlisted");
  const isOff = { ...sonnetOnly, disabled: true };
  const haikuOff = {
    ...sonnetOnly,
    disabled: true,
    models: [{ name: "claude-haiku-4-5", alias: "" }],
  };
  assert.equal(claudeWhy("claude-haiku-4-5", [sonnetOnly, haikuOff])?.why, "off");
  assert.equal(claudeWhy("claude-sonnet-4-5", [isOff], off)?.why, "off");
});

test("a Gemini key serves the models of its own catalog, not those of AI Studio", () => {
  const catalogs: Record<string, string[]> = { gemini: ["flash"], aistudio: ["flash", "carbon"] };
  const sources = {
    accounts: [],
    entries: entries({ gemini: [oneKey] }),
    idsOf: (provider: string) => catalogs[provider],
    aliasesOf: () => [],
  };
  assert.deepEqual(wholeCatalogs([], sources.entries), ["gemini"]);
  assert.equal(downModels(sources)("gemini", "flash"), undefined);
  assert.equal(downModels(sources)("aistudio", "flash")?.why, "none");
});

test("only the catalogs of providers that serve all of theirs are needed", () => {
  const keys = { claude: [sonnetOnly], codex: [oneKey], xai: [{ ...oneKey, disabled: true }] };
  const rows = [...accounts("kimi", {}), ...accounts("devin", {}), ...accounts("vertex", off)];
  assert.deepEqual(wholeCatalogs(rows, entries(keys)), ["codex", "kimi", "devin"]);
  assert.deepEqual(wholeCatalogs([], []), []);
});

test("the served list names each ID as written, and none while a needed catalog is unread", () => {
  const compat = [{ ...oneKey, name: "lab", models: [{ name: "big", alias: "Qwen/Max" }] }];
  const sources = {
    accounts: accounts("codex", {}),
    entries: entries({ "openai-compatibility": compat }),
    idsOf: (provider: string) => (provider === "codex" ? ["GPT-x"] : undefined),
    aliasesOf: (channel: string) =>
      channel === "codex" ? [{ name: "GPT-x", alias: "Quick" }] : [],
  };
  // The alias takes the place of the name, unless it is a fork or a key serves the catalog.
  assert.deepEqual(servedList(sources), ["Quick", "Qwen/Max"]);
  const both = ["GPT-x", "Quick", "Qwen/Max"];
  const forked = { ...sources, aliasesOf: () => [{ name: "gpt-x", alias: "Quick", fork: true }] };
  assert.deepEqual(servedList(forked), both);
  const keys = entries({ "openai-compatibility": compat, codex: [oneKey] });
  assert.deepEqual(servedList({ ...sources, entries: keys }), both);
  const hiding = [{ ...oneKey, "excluded-models": ["gpt-*"] }];
  const without = entries({ "openai-compatibility": compat, codex: hiding });
  assert.deepEqual(servedList({ ...sources, entries: without }), ["Quick", "Qwen/Max"]);
  assert.equal(servedList({ ...sources, idsOf: () => undefined }), undefined);
});

test("a key serves a model by its own name, whatever the accounts' aliases", () => {
  const isServed = (groups: object[], id: string, account = {}) =>
    keyNames("claude", {
      accounts: accounts("claude", account),
      entries: entries({ claude: groups }, usageOf("claude", 9, 0)),
      idsOf: () => claudeModels,
      aliasesOf: () => [{ name: "claude-haiku-4-5", alias: "quick" }],
    })(id);
  assert.equal(isServed([], "claude-haiku-4-5"), false);
  assert.equal(isServed([oneKey], "claude-haiku-4-5"), true);
  assert.equal(isServed([oneKey], "quick"), false);
  assert.equal(isServed([sonnetOnly], "claude-haiku-4-5"), false);
  // A key without a model list lacks what it excludes; its own list replaces its group's.
  const hides = (...patterns: string[]) => ({ "excluded-models": patterns });
  const own = (...patterns: string[]) => ({
    keys: [{ "@id": "k", auth_index: "k", ...hides(...patterns) }],
  });
  for (const [group, served] of [
    [hides("Claude-Haiku-4-5"), false],
    [hides("claude-haiku-*"), false],
    [hides("claude-sonnet-*"), true],
    [own("*haiku*"), false],
    [{ ...hides("*haiku*"), ...own() }, true],
  ] as const)
    assert.equal(isServed([{ ...oneKey, ...group }], "claude-haiku-4-5"), served);
  const keyFile = { account_type: "api_key" };
  assert.equal(isServed([], "claude-haiku-4-5", keyFile), true);
  assert.equal(isServed([], "quick", keyFile), false);
});
