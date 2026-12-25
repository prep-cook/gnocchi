import { strict as assert } from "node:assert";
import { test } from "node:test";
import { toRows } from "../../lib/accountRows.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import type { ApiKeyUsage } from "../../lib/api/observability.ts";
import { entriesOf } from "../../lib/providerGroups.ts";
import { accountsOf, isUnused, keyGroupsOf, needsOperator } from "./summary.ts";

const now = Date.parse("2026-11-08T12:00:00Z");
const account = (name: string, fields: Partial<Credential> = {}) =>
  ({ name, provider: "codex", status: "active", cooldowns: [], ...fields }) as Credential;
const quota = { limits: () => null, hasSource: () => false };
const rows = toRows(
  [
    account("a", { provider: "claude" }),
    account("b"),
    account("c", { disabled: true }),
    account("d", { provider: "devin", status: "error", status_message: "boom" }),
  ],
  quota,
  now,
);
const config = {
  "api-keys": {
    claude: [
      { "@id": "served", keys: [{ auth_index: "good" }] },
      { "@id": "empty", keys: [] },
      { "@id": "off", disabled: true, keys: [] },
    ],
  },
};
const entries = entriesOf(config, {}, String).flatMap(([, list]) => list);

test("accounts: those that can serve out of all, and their providers", () => {
  assert.deepEqual(accountsOf(rows), { ready: 2, total: 4, providers: 3 });
});

test("needs handling: the accounts and key groups that only a person can bring back", () => {
  assert.deepEqual(needsOperator(rows, entries), { accounts: 1, keys: 1 });
});

test("unused: neither an account nor a provider key group", () => {
  assert.equal(isUnused([], []), true);
  assert.equal(isUnused([account("a")], []), false);
  assert.equal(isUnused([], entries), false);
});

test("API keys only: the key groups that serve, of all, and their providers", () => {
  const groups = {
    "api-keys": {
      claude: [{ "@id": "a", keys: [{ auth_index: "good" }] }],
      "openai-compatibility": [
        { "@id": "b", name: "one", models: [{ name: "m" }], keys: [{ auth_index: "x" }] },
        { "@id": "c", name: "two", disabled: true, keys: [] },
      ],
    },
  };
  const listed = (usage: ApiKeyUsage | undefined) =>
    keyGroupsOf(entriesOf(groups, usage, String).flatMap(([, list]) => list));
  assert.deepEqual(listed({}), { ready: 2, total: 3, providers: 3 });
  // Without a usage report nothing says what the keys do.
  assert.deepEqual(listed(undefined), { ready: null, total: 3, providers: 3 });
});
