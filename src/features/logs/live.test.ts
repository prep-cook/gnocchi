import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { UsageRecord } from "../../lib/api/observability.ts";
import { addBatch, argOf, drains, idOf, matching } from "./live.ts";

const NOW = Date.parse("2026-12-25T12:00:00Z");
const record = (model: string, more: Partial<UsageRecord> = {}) =>
  ({ timestamp: "2026-12-25T11:59:00Z", model, ...more }) as UsageRecord;

test("drain: only a started view, on the open tab, in a shown browser tab", () => {
  const on = { isLive: true, isOpenTab: true, isVisible: true };
  assert.equal(drains(on), true);
  assert.equal(drains({ ...on, isLive: false }), false);
  assert.equal(drains({ ...on, isOpenTab: false }), false);
  assert.equal(drains({ ...on, isVisible: false }), false);
});

test("batch: unreadable and hour-old records are dropped; each request keeps its own number", () => {
  const first = addBatch([], ["not json", record("a", { request_id: "r1" })], NOW);
  const old = record("b", { timestamp: "2026-12-25T10:00:00Z" });
  const next = addBatch(first, [old, record("c")], NOW);
  assert.deepEqual(
    next.map((r) => [r.model, argOf(r)]),
    [
      ["a", "r1~1"],
      ["c", "~3"],
    ],
  );
});

test("batch: the records of a retry open apart and keep the request's ID", () => {
  const retry = record("a", { request_id: "r1" });
  const args = addBatch([], [retry, retry], NOW).map(argOf);
  assert.equal(new Set(args).size, 2);
  assert.deepEqual(args.map(idOf), ["r1", "r1"]);
  assert.equal(idOf("~3"), "");
  assert.equal(idOf("r1"), "r1");
});

test("batch: a tab keeps the newest 2,000 requests", () => {
  const rows = addBatch(
    [],
    Array.from({ length: 2_001 }, () => record("a")),
    NOW,
  );
  assert.equal(rows.length, 2_000);
  assert.equal(rows[0].seq, 2);
});

test("matching: model or ID, and failed requests only when asked", () => {
  const batch = [record("GPT", { request_id: "ab" }), record("x", { failed: true })];
  const rows = addBatch([], batch, NOW);
  assert.equal(matching(rows, "gpt", false).length, 1);
  assert.equal(matching(rows, "AB", false).length, 1);
  const failed = matching(rows, "", true);
  assert.deepEqual(
    failed.map((r) => r.model),
    ["x"],
  );
});

test("matching: a request goes by the name the client asked for", () => {
  const rows = addBatch([], [record("gpt-5-codex", { public_route: "daily" })], NOW);
  assert.equal(rows[0].model, "daily");
  assert.equal(matching(rows, "Daily", false).length, 1);
});

test("matching: only the requests of the given keys", () => {
  const batch = [record("a", { auth_index: "k1" }), record("b", { auth_index: "k2" }), record("c")];
  const rows = addBatch([], batch, NOW);
  const own = matching(rows, "", false, new Set(["k2"]));
  assert.deepEqual(
    own.map((r) => r.model),
    ["b"],
  );
  assert.equal(matching(rows, "", false, new Set()).length, 0);
});
