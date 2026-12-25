import { strict as assert } from "node:assert";
import { test } from "node:test";
import { toRows } from "../../../lib/accountRows.ts";
import type { Credential } from "../../../lib/api/credentials.ts";
import type { Limits } from "../../../lib/credentials.ts";
import { backSoon, leftOf, nextOf, providersOf } from "./facts.ts";

const now = Date.parse("2026-01-01T00:00:00Z");
const after = (hours: number) => new Date(now + hours * 3_600_000).toISOString();

type Given = { name: string; used?: number; reset?: number; back?: number; disabled?: boolean };

/** Accounts of one provider, each with the quota window and the cooldown it is given. */
function rowsOf(...given: Given[]) {
  const list = given.map(
    ({ name, back, disabled }) =>
      ({
        id: name,
        auth_index: name,
        name,
        provider: "claude",
        status: "active",
        disabled: !!disabled,
        cooldowns: back ? [{ scope: "credential", retry_at: after(back), recover_at: "" }] : [],
      }) as unknown as Credential,
  );
  const limits = (a: Credential): Limits => {
    const { used, reset = 0 } = given.find((g) => g.name === a.name)!;
    if (used === undefined) return null;
    const window = { label: { name: "weekly" as const }, used, reset: reset ? after(reset) : "" };
    return { at: now, windows: [window] };
  };
  return toRows(list, { limits, hasSource: () => true }, now);
}

test("the mean quota leaves out what is unread, stale or switched off", () => {
  const rows = rowsOf(
    { name: "a", used: 20 },
    { name: "b", used: 60 },
    { name: "unread" },
    { name: "off", used: 100, disabled: true },
  );
  assert.equal(leftOf(rows), 60);
  const stale = rowsOf({ name: "c", used: 0 }).map((r) => ({
    ...r,
    view: { ...r.view, staleAt: now },
  }));
  assert.equal(leftOf([...rows, ...stale]), 60);
  assert.equal(leftOf(rowsOf({ name: "unread" })), null);
});

test("next is the soonest recovery, and only without one the soonest reset", () => {
  const resets = [
    { name: "a", used: 10, reset: 1 },
    { name: "b", used: 90, reset: 5 },
    { name: "off", used: 90, reset: 0.5, disabled: true },
  ];
  assert.deepEqual(nextOf(rowsOf(...resets), now), { at: Date.parse(after(1)), isRecovery: false });
  assert.deepEqual(nextOf(rowsOf(...resets, { name: "w", back: 3 }), now), {
    at: Date.parse(after(3)),
    isRecovery: true,
  });
  assert.equal(nextOf(rowsOf({ name: "a" }), now), null);
});

test("the rail lists what comes back, the soonest first", () => {
  const rows = rowsOf({ name: "late", back: 4 }, { name: "ready" }, { name: "early", back: 1 });
  assert.deepEqual(
    backSoon(rows, now).map(({ row }) => row.name),
    ["early", "late"],
  );
});

test("with the key report unread, a count with key groups is unknown, and so are its requests", () => {
  const card = { id: "claude", total: 2, ready: 1, unknown: 1, act: 0, wait: 0 };
  const reads = { rows: rowsOf({ name: "a" }), now, usageAt: 0 };
  const [unread] = providersOf([card], { ...reads, usage: undefined });
  assert.equal(unread.ready, null);
  assert.equal(unread.requests, null);
  const [read] = providersOf([card], { ...reads, usage: {} });
  assert.equal(read.ready, 1);
});
