import assert from "node:assert/strict";
import { test } from "node:test";
import { required } from "./api/credential.testSupport.ts";
import type { Credential } from "./api/credentials.ts";
import type { Entry } from "./providerGroups.ts";
import { accountItems, fixOf, isDenied, keyItems, sameFile } from "./attention.ts";

const now = Date.parse("2026-11-08T12:00:00Z");
const account = (name: string, more: Partial<Credential> = {}) =>
  ({
    ...required,
    id: name,
    name,
    auth_index: "0",
    status: "active",
    ...more,
  }) as Credential;
const broken = (name: string, message: string, more: Partial<Credential> = {}) =>
  account(name, { status: "error", status_message: message, ...more });

test("only accounts that need a person are listed, each with what brings it back", () => {
  const items = accountItems(
    [
      account("ready"),
      account("off", { disabled: true, status_message: "disabled via management API" }),
      account("waits", {
        unavailable: true,
        next_retry_after: new Date(now + 60_000).toISOString(),
      }),
      broken("expired", "401 unauthorized"),
      broken("no way to sign in", "401 unauthorized", { provider: "gemini" }),
      account("suspended", { disabled: true, status_message: "organization suspended" }),
      broken("denied", "403 PERMISSION_DENIED"),
      broken("new type", "unsupported credential type", { provider: "new", unavailable: true }),
      broken("unverified", "403 verify your account", {
        provider: "antigravity",
        verification_url: "https://accounts.google.com/signin/continue",
      }),
    ],
    now,
  );
  assert.deepEqual(
    items.map((i) => [i.account.name, fixOf(i), isDenied(i)]),
    [
      ["expired", "signIn", false],
      ["no way to sign in", "retry", false],
      ["suspended", "enable", false],
      ["denied", "retry", true],
      ["new type", "replace", false],
      ["unverified", "verify", false],
    ],
  );
});

test("a key group is listed when nothing in it can serve", () => {
  const group = (id: string, more: Partial<Entry> = {}): Entry => ({
    family: "claude",
    index: 0,
    group: { "@id": id },
    name: id,
    keys: [{ key: {}, traffic: { total: [4], failed: [0], times: [""] } }],
    traffic: null,
    isReported: true,
    ...more,
  });
  const failing = [{ key: {}, traffic: { total: [4], failed: [4], times: [""] } }];
  const items = keyItems([
    group("serves"),
    group("empty", { keys: [] }),
    group("fails", { keys: failing }),
    group("off", { keys: failing, group: { "@id": "off", disabled: true } }),
  ]);
  assert.deepEqual(
    items.map((i) => [i.id, i.show]),
    [
      ["claude:empty", "noKeys"],
      ["claude:fails", "failing"],
    ],
  );
});

test("accounts of one file are named together, those without a file are not", () => {
  const first = account("shared.json", { auth_index: "1" });
  const second = account("shared.json", { auth_index: "2" });
  const memory = account("shared.json", { auth_index: "3", runtime_only: true });
  const list = [first, second, memory, account("other.json")];
  assert.deepEqual(sameFile(first, list), [second]);
  assert.deepEqual(sameFile(memory, list), []);
});
