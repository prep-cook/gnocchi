import { strict as assert } from "node:assert";
import { test } from "node:test";
import { exportName, hiddenChanges, importCounts, secretsLost } from "./backup.ts";

test("an import's counts: added, changed, removed", () => {
  const changes = [
    { kind: "client-key", id: "new", before: null, after: { ord: 0, spec: {} } },
    { kind: "setting", id: "routing", before: { spec: 1 }, after: { spec: 2 } },
    { kind: "router", id: "gone", before: { spec: {} }, after: null },
  ];
  assert.deepEqual(importCounts(changes), { added: 1, changed: 1, removed: 1 });
  assert.deepEqual(importCounts([]), { added: 0, changed: 0, removed: 0 });
});

const key = (id: string, rest: object = {}) => ({ "@id": id, "api-key": "$secret", ...rest });
const provider = { kind: "provider", id: "team", spec: { keys: [key("a"), key("b")] } };
const management = { kind: "setting", id: "management", spec: { "secret-key": "$secret" } };
const relay = {
  kind: "setting",
  id: "oauth",
  spec: {
    "relay-keys": ["$secret", "$secret"],
    servers: [
      { urls: ["turn:one"], credential: "$secret" },
      { urls: ["turn:two"], credential: "$secret" },
    ],
  },
};
const now = [provider, management, relay];
const lost = (...resources: object[]) => secretsLost(now, { resources });

test("a file that keeps every secret, or gives a new one, deletes none", () => {
  assert.deepEqual(lost(...now), { keys: 0, managementKey: false });
  const replaced = { ...provider, spec: { keys: [key("b"), key("a", { "api-key": "sk-new" })] } };
  assert.deepEqual(lost(replaced, management, relay), { keys: 0, managementKey: false });
});

test("secrets missing from a resource that stays are counted, list entries by identity", () => {
  // One provider key gone, the other without its value.
  const fewer = { ...provider, spec: { keys: [{ "@id": "b" }] } };
  assert.equal(lost(fewer, management, relay).keys, 2);
  // By what is not secret, not by position: the second server keeps its credential.
  const spec = { "relay-keys": ["$secret"], servers: [relay.spec.servers[1]] };
  assert.equal(lost(provider, management, { ...relay, spec }).keys, 2);
  // Entries without an `@id` in the file pair as the server pairs them.
  const unnamed = { ...provider, spec: { keys: [{ "api-key": "$secret" }] } };
  assert.equal(lost(unnamed, management, relay).keys, 1);
  // A new key before "a" does not stand in for it: "a" is named, and has no value.
  const added = { ...provider, spec: { keys: [{ "api-key": "new" }, { "@id": "a" }, key("b")] } };
  assert.equal(lost(added, management, relay).keys, 1);
});

test("a resource that goes is counted as removed, not as keys", () => {
  assert.equal(lost(management).keys, 0);
});

test("the management key is missed when its field or its whole section is gone", () => {
  assert.equal(lost(provider, { ...management, spec: {} }, relay).managementKey, true);
  assert.equal(lost(provider, relay).managementKey, true);
  assert.equal(secretsLost(now, {}).managementKey, true);
  assert.equal(secretsLost([provider], {}).managementKey, false);
});

test("an export is named with the local date", () => {
  assert.equal(exportName(new Date(2026, 0, 5, 23)), "cooker-config-2026-01-05.json");
});

const setting = (spec: object) => ({ kind: "setting", id: "management", spec });
const group = (id: string, spec: object = {}) => ({ kind: "provider", id, spec });
const written = [{ kind: "setting", id: "management", before: {}, after: {} }];

test("a new management key, other host names and other upstream addresses are named", () => {
  const held = [
    setting({ "secret-key": "$secret", "allowed-hosts": ["a.example"] }),
    group("moved", { "base-url": "https://one.example/v1" }),
    group("default", { "base-url": "https://two.example" }),
    group("kept", { "base-url": "$secret" }),
  ];
  const file = {
    resources: [
      setting({ "secret-key": "new", "allowed-hosts": ["b.example"] }),
      group("moved", { name: "Relay", "base-url": "https://me:pw@other.example/v1?k=1" }),
      group("default"),
      group("kept", { "base-url": "$secret" }),
      group("added", { "base-url": "https://three.example/" }),
      group("plain"),
    ],
  };
  assert.deepEqual(hiddenChanges(held, file, written), {
    isNewKey: true,
    hosts: ["b.example"],
    addresses: [
      { name: "Relay", address: "https://other.example/v1" },
      { name: "default", address: "" },
      { name: "added", address: "https://three.example" },
    ],
  });
});

test("an import that keeps them names nothing", () => {
  const held = [
    setting({ "secret-key": "$secret" }),
    group("kept", { "base-url": "https://one.example/v1" }),
  ];
  const nothing = { isNewKey: false, hosts: null, addresses: [] };
  assert.deepEqual(hiddenChanges(held, { resources: held }, written), nothing);
  // A file that repeats the stored hash changes no key: the server lists no change of it.
  const hashed = { resources: [setting({ "secret-key": "$2b$10$hash" }), held[1]] };
  assert.deepEqual(hiddenChanges(held, hashed, []), nothing);
  // No list and an empty one are the same.
  const emptied = [setting({ "secret-key": "$secret", "allowed-hosts": [] }), held[1]];
  assert.deepEqual(hiddenChanges(held, { resources: emptied }, written), nothing);
});
