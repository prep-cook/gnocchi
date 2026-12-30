import assert from "node:assert/strict";
import { test } from "node:test";
import type { Config } from "../../lib/api/config.ts";
import { absent } from "../../lib/configPath.ts";
import type { Entry } from "../../lib/providerGroups.ts";
import {
  canExclude,
  coverage,
  excludedPatterns,
  hidingOf,
  exclusionChanges,
  hidingPatterns,
  holders,
  isExcluded,
  refusedPart,
  skippedKeys,
  stillServing,
} from "./exclusions.ts";

const config = (): Config => ({
  oauth: { "excluded-models": { claude: ["old-*"] } },
  "api-keys": {
    claude: [
      { "@id": "g1", keys: [{ "@id": "k1" }] },
      {
        "@id": "g2",
        "excluded-models": ["old-*"],
        keys: [
          { "@id": "k2", "excluded-models": [] },
          { "@id": "k3", "excluded-models": ["*"] },
          { "@id": "k4", "excluded-models": ["mine"] },
        ],
      },
    ],
    codex: [{ "@id": "g3", keys: [{ "@id": "k5" }] }],
  },
});

type Tree = { [key: string]: unknown };

/** The config after the server took the writes. */
function applied(before: Config, changes: ReturnType<typeof exclusionChanges>): Config {
  const next = structuredClone(before) as Tree;
  for (const { path, next: value } of changes) {
    const keys = path.split("/");
    const last = keys.pop()!;
    const parent = keys.reduce((node, key) => (node[key] ??= {}) as Tree, next);
    if (value === absent) delete parent[last];
    else parent[last] = value;
  }
  return next;
}

test("excluding reaches the accounts, every group and every key with a list of its own", () => {
  const changes = exclusionChanges(config(), "claude", ["opus"], "excluded");
  assert.deepEqual(
    changes.map((c) => c.path),
    ["oauth/excluded-models/claude", "api-keys/claude", "api-keys/openai-compatibility"],
  );
  assert.deepEqual(changes[0].before, ["old-*"]);
  assert.deepEqual(changes[0].next, ["old-*", "opus"]);
  assert.deepEqual(changes[1].next, [
    { "@id": "g1", "excluded-models": ["opus"], keys: [{ "@id": "k1" }] },
    {
      "@id": "g2",
      "excluded-models": ["old-*", "opus"],
      keys: [
        { "@id": "k2", "excluded-models": ["opus"] },
        { "@id": "k3", "excluded-models": ["*"] },
        { "@id": "k4", "excluded-models": ["mine", "opus"] },
      ],
    },
  ]);
});

test("allowing again undoes exactly the exclusion", () => {
  const excluded = applied(config(), exclusionChanges(config(), "claude", ["opus"], "excluded"));
  assert.equal(coverage(excluded, "claude", "Opus"), "all");
  assert.equal(isExcluded(excluded, "claude", "opus"), true);
  assert.deepEqual(exclusionChanges(excluded, "claude", ["opus"], "excluded"), []);
  const allowed = applied(excluded, exclusionChanges(excluded, "claude", ["opus"], "allowed"));
  assert.deepEqual(allowed, config());
});

test("several patterns are excluded in one write, and one that is there is not written twice", () => {
  const once = exclusionChanges(config(), "claude", ["old-*", "opus", "*"], "excluded");
  const excluded = applied(config(), once);
  assert.deepEqual(once[0].next, ["old-*", "opus", "*"]);
  for (const pattern of ["old-*", "opus", "*"])
    assert.equal(isExcluded(excluded, "claude", pattern), true, pattern);
  assert.deepEqual(exclusionChanges(excluded, "claude", ["opus", "*"], "excluded"), []);
});

test("excluding every model and allowing it again gives back each key's own list", () => {
  const excluded = applied(config(), exclusionChanges(config(), "claude", ["*"], "excluded"));
  assert.equal(coverage(excluded, "claude", "opus"), "all");
  assert.equal(isExcluded(excluded, "claude", "*"), true);
  assert.deepEqual(excludedPatterns(excluded, "claude"), ["old-*", "*", "mine"]);
  const allowed = applied(excluded, exclusionChanges(excluded, "claude", ["*"], "allowed"));
  assert.deepEqual(allowed, config());
});

test("the groups and keys that lose a rule are named, one that is switched off is not", () => {
  const entries = (config()["api-keys"] as { claude: Entry["group"][] }).claude.map(
    (group, i) => ({ family: "claude", name: `g${i + 1}`, group }) as unknown as Entry,
  );
  assert.deepEqual(holders(entries, "claude", "old-*"), [{ name: "g2" }]);
  assert.deepEqual(holders(entries, "claude", "mine"), [{ name: "g2", key: 3 }]);
  assert.deepEqual(holders(entries, "claude", "*"), []);
  assert.deepEqual(holders(entries, "codex", "mine"), []);
});

test("every place the notice speaks of is a condition, also one that needs no change", () => {
  const accounts = { "excluded-models": { claude: ["opus"] } };
  const keys = { claude: [{ "@id": "g", keys: [{ "@id": "k" }] }] };
  const [first] = exclusionChanges(
    { oauth: accounts, "api-keys": keys },
    "claude",
    ["opus"],
    "excluded",
  );
  assert.deepEqual(first, {
    path: "oauth/excluded-models/claude",
    before: ["opus"],
    next: ["opus"],
  });
  // Where nothing is stored, the condition is that the parent stays without it: nothing is added.
  const held = { claude: [{ "@id": "g", "excluded-models": ["opus"], keys: [] }] };
  const [none] = exclusionChanges({ "api-keys": held }, "claude", ["opus"], "allowed");
  assert.deepEqual(none, { path: "oauth", before: absent, next: absent });
});

test("an empty list of the accounts is a condition the server can meet", () => {
  const empty = { ...config(), oauth: { "excluded-models": null } } as unknown as Config;
  const [accounts] = exclusionChanges(empty, "claude", ["mine"], "allowed");
  assert.deepEqual(accounts, { path: "oauth/excluded-models", before: null, next: null });
});

test("keys exclude for `gemini` and accounts for `aistudio`, each in its own place", () => {
  const stored: Config = {
    oauth: { "excluded-models": { aistudio: ["old"] } },
    "api-keys": { gemini: [{ "@id": "g", keys: [{ "@id": "k" }] }] },
  };
  const paths = (channel: "gemini" | "aistudio") =>
    exclusionChanges(stored, channel, ["flash"], "excluded").map((c) => c.path);
  assert.deepEqual(paths("gemini"), [
    "api-keys/gemini",
    "api-keys/interactions",
    "api-keys/openai-compatibility",
  ]);
  assert.deepEqual(paths("aistudio"), [
    "oauth/excluded-models/aistudio",
    "api-keys/openai-compatibility",
  ]);
  assert.deepEqual(excludedPatterns(stored, "gemini"), []);
  assert.equal(isExcluded(stored, "aistudio", "old"), true);
  assert.equal(canExclude(stored, "gemini"), true);
  assert.equal(canExclude({}, "gemini"), false);
  assert.equal(canExclude({}, "aistudio"), true);
  assert.equal(isExcluded({}, "gemini", "flash"), false);
});

test("a pattern counts as listed only when it is the same text", () => {
  const all: Config = { oauth: { "excluded-models": { claude: ["claude-3-*"] } } };
  assert.equal(isExcluded(all, "claude", "claude-3-*"), true);
  assert.equal(isExcluded(all, "claude", "claude-3-"), false);
  assert.equal(exclusionChanges(all, "claude", ["claude-3-"], "excluded").length > 0, true);
});

test("allowing every model again never switches a key back on", () => {
  assert.deepEqual(exclusionChanges(config(), "claude", ["*"], "allowed"), []);
  assert.deepEqual(excludedPatterns(config(), "claude"), ["old-*", "mine"]);
});

test("a model some accounts or keys still serve is only partly excluded", () => {
  // The first group and the key with an empty list of its own do not have the pattern.
  assert.equal(coverage(config(), "claude", "old-1"), "some");
  assert.equal(isExcluded(config(), "claude", "old-*"), false);
  assert.equal(coverage(config(), "claude", "opus"), "none");
  assert.equal(coverage(config(), "kimi", "k"), "none");
});

test("a refused write names its part", () => {
  assert.equal(refusedPart("oauth/excluded-models/claude"), "accounts");
  assert.equal(refusedPart("oauth"), "accounts");
  assert.equal(refusedPart("api-keys/gemini"), "gemini");
  assert.equal(refusedPart("api-keys/openai-compatibility"), "openai-compatibility");
  assert.equal(refusedPart("api-keys/claude/0/keys"), "claude");
  assert.equal(refusedPart("routing/strategy"), null);
});

test("OpenAI-compatible groups that go on serving the model are named", () => {
  const entry = (name: string, group: Entry["group"]) =>
    ({ family: "openai-compatibility", name, group, keys: [], traffic: null }) as unknown as Entry;
  const entries = [
    entry("a", { models: [{ name: "x", alias: "Opus" }] }),
    entry("b", { models: [{ name: "opus", alias: "y" }] }),
    entry("off", { disabled: true, models: [{ name: "opus" }] }),
  ];
  assert.deepEqual(stillServing(entries, "opus"), ["a"]);
  assert.deepEqual(stillServing(entries, "*"), ["a", "b"]);
  assert.deepEqual(stillServing(entries, ""), []);
});

test("a group's list that no key takes hides nothing, and its rule can still be removed", () => {
  const unused: Config = {
    "api-keys": {
      gemini: [
        { "@id": "own", "excluded-models": ["flash"], keys: [{ "excluded-models": [] }] },
        { "@id": "empty", "excluded-models": ["pro"], keys: [] },
      ],
    },
  };
  assert.deepEqual(hidingPatterns(unused, "gemini"), []);
  assert.equal(coverage(unused, "gemini", "flash"), "none");
  assert.deepEqual(excludedPatterns(unused, "gemini"), ["flash", "pro"]);
  assert.deepEqual(hidingPatterns(config(), "claude"), ["old-*", "mine"]);
});

test("the switched-off keys an exclusion skips are named", () => {
  const entries = (config()["api-keys"] as { claude: Entry["group"][] }).claude.map(
    (group, i) => ({ family: "claude", name: `g${i + 1}`, group }) as unknown as Entry,
  );
  assert.deepEqual(skippedKeys(entries, "claude", "opus"), [{ name: "g2", key: 2 }]);
  assert.deepEqual(skippedKeys(entries, "claude", "*"), [{ name: "g2", key: 2 }]);
  assert.deepEqual(skippedKeys(entries, "codex", "opus"), []);
});

test("a key group that excludes every model leaves the models of the other sources alone", () => {
  const off = (accounts: string[]): Config => ({
    oauth: { "excluded-models": { codex: accounts } },
    "api-keys": { codex: [{ "@id": "g", "excluded-models": ["*"], keys: [{ "@id": "k" }] }] },
  });
  const hiding = (accounts: string[]) => hidingOf(off(accounts), "codex", "gpt-6-luna");
  assert.deepEqual(hiding([]), { excludedBy: undefined, isPartial: false });
  assert.deepEqual(hiding(["gpt-5*"]), { excludedBy: undefined, isPartial: false });
  assert.deepEqual(hiding(["*"]), { excludedBy: "*", isPartial: false });
  // Allowing the model again takes off its own pattern, not the switch of a source.
  assert.deepEqual(hiding(["*", "gpt-6*"]), { excludedBy: "gpt-6*", isPartial: false });
  const some = off(["gpt-6*"]);
  (some["api-keys"] as Record<string, unknown[]>).codex.push({
    "@id": "h",
    keys: [{ "@id": "l" }],
  });
  assert.deepEqual(hidingOf(some, "codex", "gpt-6-luna"), {
    excludedBy: "gpt-6*",
    isPartial: true,
  });
});
