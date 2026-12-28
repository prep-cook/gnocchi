import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiKeyUsage } from "./api/observability.ts";
import {
  countKeys,
  entriesOf,
  entryId,
  familyOfUsage,
  groupNames,
  groupsOf,
  isFailing,
  keyTraffic,
  showOf,
  storedGroups,
  waitsOf,
  type Entry,
} from "./providerGroups.ts";

const bucket = (success: number, failed: number) => ({ start: "", success, failed });

test("entryId follows the persisted provider when groups reorder and rejects missing IDs", () => {
  const first = { "@id": "provider-a", name: "a", keys: [] };
  const second = { "@id": "provider-b", name: "b", keys: [] };
  const before = entriesOf({ "api-keys": { claude: [first, second] } }, undefined, String)[0][1];
  const after = entriesOf({ "api-keys": { claude: [second, first] } }, undefined, String)[0][1];
  assert.equal(entryId(before[0]), "claude:provider-a");
  assert.equal(entryId(after[1]), entryId(before[0]));
  assert.notEqual(entryId(after[0]), entryId(before[0]));
  assert.throws(() => entryId({ family: "claude", group: {} }), /persisted identity/);
});

test("the usage report's provider names lead back to the family of their keys", () => {
  assert.equal(familyOfUsage("claude"), "claude");
  assert.equal(familyOfUsage("gemini-interactions"), "interactions");
  assert.equal(familyOfUsage("my relay"), "openai-compatibility");
});

const usage: ApiKeyUsage = {
  claude: {
    "auth-a": {
      success: 1,
      failed: 0,
      cooldowns: [],
      recent_requests: [bucket(2, 1), bucket(0, 0)],
    },
  },
  openrouter: {
    "auth-b": { success: 5, failed: 0, cooldowns: [], recent_requests: [bucket(9, 0)] },
  },
};

test("storedGroups keeps null and reads a missing family as the empty list", () => {
  assert.equal(storedGroups({ "api-keys": { claude: null } }, "claude"), null);
  assert.deepEqual(storedGroups({ "api-keys": {} }, "claude"), []);
  assert.deepEqual(storedGroups({}, "codex"), []);
  assert.deepEqual(storedGroups({ "api-keys": null }, "codex"), []);
  assert.deepEqual(groupsOf(null), []);
});

test("groupNames numbers unnamed groups and tells duplicates apart", () => {
  const unnamed = (n: number) => `Group ${n}`;
  assert.deepEqual(groupNames([{}, { name: " " }, { name: "a" }, { name: "a" }], unnamed), [
    "Group 1",
    "Group 2",
    "a",
    "a #4",
  ]);
});

test("groupNames keeps every name distinct when a suffixed name already exists", () => {
  const names = groupNames([{ name: "a" }, { name: "a" }, { name: "a #2" }], (n) => `Group ${n}`);
  assert.deepEqual(names, ["a", "a #2", "a #2 #3"]);
  assert.equal(new Set(names).size, 3);
  const mixed = groupNames([{ name: "a #2" }, { name: "a" }, { name: "a" }], (n) => `Group ${n}`);
  assert.equal(new Set(mixed).size, 3);
});

test("keyTraffic uses auth_index with masked keys, under the family or compatibility name", () => {
  const claude = keyTraffic(
    usage,
    "claude",
    { name: "team" },
    { "api-key": "$secret", auth_index: "auth-a" },
  );
  assert.deepEqual(claude, { total: [3, 0], failed: [1, 0], times: ["", ""] });
  const compat = { name: "OpenRouter", "base-url": "https://r.example/v1" };
  assert.deepEqual(
    keyTraffic(usage, "openai-compatibility", compat, {
      "api-key": "$secret",
      auth_index: "auth-b",
    }),
    {
      total: [9],
      failed: [0],
      times: [""],
    },
  );
  assert.equal(keyTraffic(usage, "claude", {}, { auth_index: "auth-x" }), null);
  assert.equal(keyTraffic(undefined, "claude", {}, { auth_index: "auth-a" }), null);
  assert.equal(keyTraffic(usage, "claude", {}, { "api-key": "$secret" }), null);
  assert.equal(keyTraffic(usage, "claude", {}, { "api-key": "auth-a" }), null);
});

test("keyTraffic reads Interactions keys under the server's provider name", () => {
  const reported: ApiKeyUsage = {
    "gemini-interactions": {
      "auth-i": { success: 2, failed: 0, cooldowns: [], recent_requests: [bucket(2, 0)] },
    },
  };
  assert.deepEqual(keyTraffic(reported, "interactions", {}, { auth_index: "auth-i" })?.total, [2]);
});

test("entriesOf lists configured families in order and adds up each group's keys", () => {
  const config = {
    "api-keys": {
      codex: [],
      claude: [
        {
          "@id": "provider-team",
          name: "team",
          keys: [
            { "@id": "key-a", "api-key": "$secret", auth_index: "auth-a" },
            { "@id": "key-x", "api-key": "$secret", auth_index: "auth-x" },
          ],
        },
      ],
    },
  };
  const entries = entriesOf(config, usage, (n) => `Group ${n}`);
  assert.deepEqual(
    entries.map(([family, list]) => [family, list.map((e) => e.name)]),
    [["claude", ["team"]]],
  );
  assert.deepEqual(entries[0][1][0].traffic, { total: [3, 0], failed: [1, 0], times: ["", ""] });
  assert.equal(entries[0][1][0].group, config["api-keys"].claude[0]);
  assert.equal(entries[0][1][0].group["@id"], "provider-team");
  assert.equal(entries[0][1][0].keys[0].key, config["api-keys"].claude[0].keys[0]);
  assert.equal(entries[0][1][0].keys[0].key["@id"], "key-a");
  const group = config["api-keys"].claude[0];
  const reordered = { ...group, keys: [...group.keys].reverse(), disabled: true };
  const updated = entriesOf({ "api-keys": { claude: [reordered] } }, usage, String)[0][1][0];
  assert.equal(updated.group["@id"], "provider-team");
  assert.deepEqual(
    updated.keys.map(({ key }) => key["@id"]),
    ["key-x", "key-a"],
  );
  assert.equal(updated.keys[1].key.auth_index, "auth-a");
  assert.equal(updated.keys[1].key["api-key"], "$secret");
});

test("a key is failing when at least half of its requests failed", () => {
  assert.equal(isFailing(null), false);
  assert.equal(isFailing({ total: [4, 0], failed: [1, 0] }), false);
  assert.equal(isFailing({ total: [2, 2], failed: [1, 1] }), true);
});

const traffic = (total: number, failed: number) => ({
  total: [total],
  failed: [failed],
  times: [""],
});
const entry = (
  family: Entry["family"],
  group: Entry["group"],
  ...keys: Entry["keys"][number]["traffic"][]
) =>
  ({
    family,
    group,
    keys: keys.map((t) => ({ key: {}, traffic: t })),
    isReported: true,
  }) as unknown as Entry;

test("a group that cannot serve does not say that it serves", () => {
  const compat = "openai-compatibility";
  assert.equal(showOf(entry(compat, {}, null)), "noModels");
  assert.equal(showOf(entry(compat, { models: [{}] }, null)), "noModels");
  assert.equal(showOf(entry(compat, { models: [{ name: "m" }] }, null)), "ready");
  // The other families serve their provider's catalog.
  assert.equal(showOf(entry("claude", {}, null)), "ready");
  // Few failures each, but no key without one.
  assert.equal(showOf(entry("claude", {}, traffic(9, 1), traffic(9, 1))), "errors");
  assert.equal(showOf(entry("claude", {}, traffic(9, 1), null)), "ready");
  // A failing key is not hidden by the few failures of the other.
  assert.equal(showOf(entry("claude", {}, traffic(2, 2), traffic(9, 1))), "someFailing");
  assert.equal(showOf(entry("claude", {}, traffic(2, 2))), "failing");
});

test("a group is all failing only where no key of it waits", () => {
  const one = entry("claude", {}, traffic(2, 2), null);
  one.keys[1].wait = { provider: "claude", authIndex: "b", until: 1, models: [] };
  assert.equal(showOf(one), "cooling");
});

test("a key that is switched off does not count as one that serves", () => {
  const one = entry("claude", {}, traffic(2, 2), null, null);
  one.keys[2].key["excluded-models"] = ["*"];
  one.keys[1].wait = { provider: "claude", authIndex: "b", until: 1, models: [] };
  assert.equal(showOf(one), "cooling");
  one.keys.splice(1, 1);
  assert.equal(showOf(one), "failing");
  one.keys.shift();
  assert.equal(showOf(one), "disabled");
});

test("countKeys counts keys that can serve and keys that are failing", () => {
  const off = entry("claude", {}, null);
  off.keys[0].key["excluded-models"] = ["*"];
  const entries = [
    entry("claude", {}, null, traffic(2, 2)),
    entry("codex", { disabled: true }, null),
    entry("openai-compatibility", {}, null),
    off,
  ];
  assert.deepEqual(countKeys(entries), { total: 5, ready: 1, failing: 1 });
  assert.deepEqual(countKeys([]), { total: 0, ready: 0, failing: 0 });
});

test("one failed request among many does not take a key out of service", () => {
  const one = entry("openai-compatibility", { models: [{ name: "m" }] }, traffic(13, 1));
  assert.equal(showOf(one), "errors");
  assert.deepEqual(countKeys([one]), { total: 1, ready: 1, failing: 0 });
});

test("without a usage report a group set up to serve is unknown, never serving", () => {
  const config = {
    "api-keys": {
      claude: [
        { "@id": "a", keys: [{ auth_index: "bad" }, { auth_index: "good" }] },
        { "@id": "b", keys: [] },
      ],
      codex: [{ "@id": "c", disabled: true, keys: [{ auth_index: "off" }] }],
      "openai-compatibility": [{ "@id": "d", name: "d", keys: [{ auth_index: "x" }] }],
    },
  };
  const listed = (usage?: ApiKeyUsage) =>
    entriesOf(config, usage, String).flatMap(([, entries]) => entries);
  const unread = listed();
  assert.deepEqual(unread.map(showOf), ["unknown", "noKeys", "disabled", "noModels"]);
  assert.deepEqual(countKeys(unread), { total: 4, ready: null, failing: 0 });
  // Nothing here could serve, whatever a report says.
  assert.deepEqual(countKeys(unread.slice(1)), { total: 2, ready: 0, failing: 0 });
  const recent_requests = [{ start: "", success: 0, failed: 2 }];
  // A report kept from before a failed read counts, and so does one without this group's keys.
  const kept = listed({
    claude: { bad: { success: 0, failed: 2, cooldowns: [], recent_requests } },
  });
  assert.deepEqual(kept.map(showOf), ["someFailing", "noKeys", "disabled", "noModels"]);
  assert.deepEqual(countKeys(kept), { total: 4, ready: 1, failing: 1 });
  assert.equal(showOf(listed({})[0]), "ready");
});

const cooling = (scope: "credential" | "model", minute: number, model?: string) => ({
  scope,
  model_key: model,
  reason: "quota" as const,
  retry_at: new Date(minute * 60_000).toISOString(),
  remaining_seconds: 60,
});

/** A Claude group of two keys, the report naming what holds each back. */
const cooled = (...held: ReturnType<typeof cooling>[][]) => cooledAt(0, ...held);

function cooledAt(now: number, ...held: ReturnType<typeof cooling>[][]) {
  const report = (cooldowns: ReturnType<typeof cooling>[]) => ({
    success: 0,
    failed: 0,
    recent_requests: [],
    cooldowns,
  });
  const keys = [{ auth_index: "k0" }, { auth_index: "k1" }];
  const claude = Object.fromEntries(keys.map((k, i) => [k.auth_index, report(held[i] ?? [])]));
  const config = { "api-keys": { claude: [{ "@id": "team", keys }] } };
  // The clock stands before every wait above ends.
  return entriesOf(config, { claude }, String, now)[0][1][0];
}

test("a key waits until it is back as a whole, and a model on it for itself", () => {
  assert.deepEqual(waitsOf(cooled()), []);
  const [wait] = waitsOf(cooled([cooling("credential", 9), cooling("model", 2, "m")]));
  assert.equal(wait.provider, "claude");
  assert.equal(wait.authIndex, "k0");
  assert.equal(wait.until, 9 * 60_000);
  assert.deepEqual(wait.models, [{ model: "m", until: 2 * 60_000 }]);
  assert.equal(waitsOf(cooled([cooling("model", 2, "m")]))[0].until, undefined);
});

test("a group cools once every key waits, and until then serves", () => {
  const whole = [cooling("credential", 9)];
  assert.equal(showOf(cooled(whole, whole)), "cooling");
  assert.equal(showOf(cooled(whole)), "ready");
  assert.equal(showOf(cooled([cooling("model", 2, "m")])), "ready");
  assert.deepEqual(countKeys([cooled(whole)]), { total: 2, ready: 1, failing: 0 });
});

test("a wait that is over by the page's clock is none, though the report still lists it", () => {
  const held = [cooling("credential", 9), cooling("model", 2, "m")];
  const [modelOver] = waitsOf(cooledAt(2 * 60_000, held));
  assert.deepEqual([modelOver.until, modelOver.models], [9 * 60_000, []]);
  assert.deepEqual(waitsOf(cooledAt(9 * 60_000, held)), []);
  const whole = [cooling("credential", 9)];
  assert.equal(showOf(cooledAt(9 * 60_000, whole, whole)), "ready");
});
