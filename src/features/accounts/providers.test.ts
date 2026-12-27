import assert from "node:assert/strict";
import { test } from "node:test";
import { toRows } from "../../lib/accountRows.ts";
import { required } from "../../lib/api/credential.testSupport.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import type { Entry, Family } from "../../lib/providerGroups.ts";
import { cardsOf } from "./providers.ts";

const now = Date.parse("2026-12-25T12:00:00Z");
const account = (id: string, provider: string, fields: Partial<Credential> = {}) =>
  ({
    ...required,
    id,
    name: id,
    auth_index: "",
    status: "active",
    provider,
    ...fields,
  }) as Credential;
const rows = (...list: Credential[]) =>
  toRows(list, { limits: () => null, hasSource: () => false }, now);
const entry = (family: Family, disabled = false, isReported = true): Entry => ({
  family,
  index: 0,
  group: { "@id": "g", disabled },
  name: "g",
  keys: [{ key: { "@id": "k" }, traffic: null }],
  traffic: null,
  isReported,
});

test("a card counts accounts and key groups together", () => {
  const cooling = {
    cooldowns: [{ scope: "credential", retry_at: new Date(now + 60_000).toISOString() }],
  } as Partial<Credential>;
  const list = rows(
    account("a", "claude"),
    account("b", "claude", cooling),
    account("c", "claude", { disabled: true }),
  );
  assert.deepEqual(cardsOf(list, [entry("claude"), entry("claude", true)]), [
    { id: "claude", total: 5, ready: 2, unknown: 0, act: 0, wait: 1 },
  ]);
});

test("a key group whose usage could not be read is unknown, not usable", () => {
  assert.deepEqual(cardsOf([], [entry("claude", false, false), entry("claude", true, false)]), [
    { id: "claude", total: 2, ready: 0, unknown: 1, act: 0, wait: 0 },
  ]);
});

test("a provider that needs a person comes first, the others in the fixed order", () => {
  const list = rows(
    account("a", "unheard-of"),
    account("b", "vertex"),
    account("f", "copilot"),
    account("c", "claude"),
    account("d", "xai", { status: "error", status_message: "HTTP 401" }),
    account("e", "devin", { disabled: true, status_message: "account suspended" }),
  );
  assert.deepEqual(
    cardsOf(list, [entry("gemini")]).map((c) => c.id),
    ["xai", "devin", "claude", "gemini", "copilot", "vertex", "unheard-of"],
  );
});
