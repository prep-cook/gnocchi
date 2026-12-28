import assert from "node:assert/strict";
import { test } from "node:test";
import { dayOf } from "../../lib/keyWords.ts";
import {
  countWords,
  detailWords,
  draftOf,
  isBehind,
  rebaseLimits,
  refusedField,
  resetWords,
  specOf,
  switched,
  usedOf,
  type LimitDraft,
} from "./limits.ts";
import { readTokens } from "./tokenUnits.ts";

Object.assign(globalThis, { location: { href: "http://cpa.test/management.html" } });
// A dynamic import, so that the location is there before the API client reads it.
const { limitProblem } = await import("./refusal.ts");

/** Noon of a day, here: the tests hold in every time zone. */
const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).getTime();
const now = at(10);
const iso = (time: number) => new Date(time).toISOString();
const none: LimitDraft = draftOf();

const count = { id: "a", state: "ready", resets_at: null, tokens: null, cost_usd: null };

test("the use of a limit is in its own kind, and unread use is not zero", () => {
  const tokens = { key: "k", limit: { tokens: 5_000_000, reset: "month" as const } };
  const usage = { ...count, tokens: { used: 1_200_000, limit: 5_000_000 } };
  assert.deepEqual(usedOf(tokens, usage), { words: "1.2M of 5M tokens", percent: 24 });
  assert.deepEqual(usedOf(tokens, undefined), { words: "— of 5M tokens", percent: null });

  const money = { key: "k", limit: { usd: 10, reset: "month" as const } };
  const cost = { ...count, cost_usd: { used: "3.200000000", limit: "10" } };
  assert.deepEqual(usedOf(money, cost), { words: "$3.20 / $10", percent: 32 });
  // A report from before the kind was changed says nothing of the new one.
  assert.deepEqual(usedOf(money, usage), { words: "— / $10", percent: null });
  assert.deepEqual(usedOf({ key: "k" }, count), { words: "No limit", percent: null });
});

test("a write has the one kind that is chosen, and the other number stays in the form", () => {
  const stored = { key: "k", limit: { tokens: 9, reset: "week" as const, window: "x" } };
  const typed = { ...draftOf(stored), counted: "usd" as const, usd: 2.5 };
  assert.deepEqual(specOf(stored, typed, now).limit, { usd: 2.5, reset: "week", window: "x" });
  assert.deepEqual(specOf(stored, { ...typed, counted: "tokens" }, now), stored);
  assert.deepEqual(specOf(stored, { ...typed, usd: null }, now), { key: "k" });
  const paid = { key: "k", limit: { usd: 2.5, reset: "week" as const } };
  assert.deepEqual(specOf(paid, draftOf(paid), now), paid);
});

test("another kind or another period starts the count anew, and another amount does not", () => {
  const limit = { tokens: 9, reset: "week" as const };
  const draft = draftOf({ limit });
  const tokens = readTokens(10);
  const anew = "Saving restarts the count at 0.";
  assert.equal(countWords(limit, draft, "Resets soon"), "Resets soon");
  assert.equal(countWords(limit, { ...draft, tokens }, "Resets soon"), "Resets soon");
  assert.equal(countWords(limit, { ...draft, reset: "day" }, "Resets soon"), anew);
  assert.equal(countWords(limit, { ...draft, counted: "usd", usd: 5 }, "Resets soon"), anew);
  // Without a limit there is nothing to count, before or after.
  assert.equal(countWords(limit, { ...draft, counted: "usd" }, "Resets soon"), undefined);
  assert.equal(countWords(undefined, { ...draft, tokens }, undefined), undefined);
});

test("an amount the server does not take is refused before it is sent", () => {
  const field = (usd: number | null) => limitProblem({ ...none, counted: "usd", usd })?.field;
  for (const usd of [null, 0.000001, 0.1, 2.5, 1_000_000]) assert.equal(field(usd), undefined);
  for (const usd of [0, -1, 0.0000001, 1.0000001, 1_000_000.01]) assert.equal(field(usd), "limit");
  // The number of the kind that is not chosen is not written, so it is not checked.
  assert.equal(limitProblem({ ...none, usd: 0 }), null);
});

test("a field whose text is no number is refused, though the draft still holds a value", () => {
  const typed = { ...none, perMinute: 5, unread: ["perMinute" as const] };
  assert.deepEqual(limitProblem(typed), { field: "perMinute", message: "Enter a number." });
});

test("a reset is said as its date, and a count that never starts anew says nothing", () => {
  assert.equal(resetWords(iso(at(16))), "Resets on Jan 16, 2027");
  assert.equal(resetWords(null), undefined);
  assert.equal(resetWords(undefined), undefined);
});

test("an empty form adds nothing to the key, and a filled one a limit and an expiry", () => {
  assert.deepEqual(specOf({ key: "k" }, none, now), { key: "k" });
  const filled: LimitDraft = { ...none, tokens: readTokens(500), reset: "month", span: "7" };
  const spec = specOf({ key: "k" }, filled, now);
  assert.deepEqual(spec.limit, { tokens: 500, reset: "month" });
  assert.equal(dayOf(spec["expires-at"] ?? ""), "2027-01-17");
  assert.equal(new Date(spec["expires-at"] ?? "").getHours(), 23);
  assert.match(spec["expires-at"] ?? "", /:59Z$/);
});

test("a write keeps what the form does not hold, and an untouched form changes nothing", () => {
  const stored = {
    key: "$secret",
    disabled: true,
    "expires-at": iso(at(20, 8)),
    limit: { tokens: 9, reset: "week" as const, window: "x" },
    note: "kept",
  };
  assert.deepEqual(specOf(stored, draftOf(stored), now), stored);
  const later = { ...draftOf(stored), tokens: readTokens(10), date: "2027-01-25" };
  const moved = specOf(stored, later, now);
  assert.deepEqual(moved.limit, { tokens: 10, reset: "week", window: "x" });
  assert.equal(dayOf(moved["expires-at"] ?? ""), "2027-01-25");
  assert.deepEqual(specOf(stored, none, now), { key: "$secret", disabled: true, note: "kept" });
});

test("a limit that never resets is written with its period, which the server requires", () => {
  const spec = specOf({ key: "k" }, { ...none, tokens: readTokens(500) }, now);
  assert.deepEqual(spec.limit, { tokens: 500, reset: "never" });
});

test("a period set back to never is written over the stored one", () => {
  const stored = { key: "k", limit: { tokens: 9, reset: "day" as const } };
  const next = specOf(stored, { ...draftOf(stored), reset: "never" }, now);
  assert.deepEqual(next.limit, { tokens: 9, reset: "never" });
});

test("the models and the two request limits are read, written, changed and removed", () => {
  const stored = {
    key: "k",
    models: ["claude-*", "gpt-5.6-sol"],
    "max-concurrent-requests": 4,
    "requests-per-minute": 60,
    note: "kept",
  };
  const draft = draftOf(stored);
  assert.deepEqual([draft.models, draft.concurrent, draft.perMinute], [stored.models, 4, 60]);
  assert.deepEqual(specOf(stored, draft, now), stored);
  const moved = { ...draft, models: ["o3"], concurrent: 1, perMinute: 2 };
  assert.deepEqual(specOf(stored, moved, now), {
    key: "k",
    models: ["o3"],
    "max-concurrent-requests": 1,
    "requests-per-minute": 2,
    note: "kept",
  });
  const cleared = { ...draft, models: [], concurrent: null, perMinute: null };
  assert.deepEqual(specOf(stored, cleared, now), { key: "k", note: "kept" });
  // A number the server refuses is sent as typed, so that the refusal says so.
  assert.equal(specOf({ key: "k" }, { ...none, concurrent: 0 }, now)["max-concurrent-requests"], 0);
});

test("a form over a key that changed meanwhile keeps what was typed and takes the rest", () => {
  const was = { key: "k", limit: { tokens: 9, reset: "week" as const }, models: ["o3"] };
  const typed = { ...draftOf(was), tokens: readTokens(10), perMinute: 5 };
  const theirs = {
    key: "k",
    disabled: true,
    limit: { tokens: 9, reset: "day" as const },
    "expires-at": iso(at(20)),
    "requests-per-minute": 7,
  };
  assert.deepEqual(specOf(theirs, rebaseLimits(was, theirs, typed), now), {
    ...theirs,
    limit: { tokens: 10, reset: "day" },
    "requests-per-minute": 5,
  });
  assert.deepEqual(rebaseLimits(was, theirs, draftOf(was)), draftOf(theirs));
  // The number and its kind are one field, as are the span and its date.
  const paid = { key: "k", limit: { usd: 3, reset: "week" as const } };
  assert.deepEqual(specOf(paid, rebaseLimits(was, paid, typed), now).limit, {
    tokens: 10,
    reset: "week",
  });
  const dated = { ...draftOf(theirs), date: "2027-01-25" };
  const forever = rebaseLimits(theirs, { key: "k" }, dated);
  assert.deepEqual([forever.span, forever.date], ["date", "2027-01-25"]);
  // A field that shows text which is no number keeps the value under it.
  const unread = { ...draftOf(was), unread: ["concurrent" as const] };
  const limited = { ...was, "max-concurrent-requests": 2 };
  const rebased = rebaseLimits(was, limited, unread);
  assert.deepEqual([rebased.concurrent, rebased.unread], [null, ["concurrent"]]);
});

test("the tooltip names the reset and what limits requests, and nothing for a key without", () => {
  assert.deepEqual(detailWords({ key: "k" }, undefined), []);
  const spec = {
    key: "k",
    models: ["a", "b"],
    "max-concurrent-requests": 2,
    "requests-per-minute": 1_000,
  };
  assert.deepEqual(detailWords(spec, { ...count, resets_at: iso(at(16)) }), [
    "Resets on Jan 16, 2027",
    "Allowed models: a and b",
    "Concurrency limit: 2 requests",
    "Rate limit: 1,000 requests/min",
  ]);
  // Amounts from a thousand dollars can be wider than the cell, which cuts them.
  const small = { key: "k", limit: { usd: 999.999999, reset: "never" as const } };
  assert.deepEqual(detailWords(small, count), []);
  const paid = { key: "k", limit: { usd: 999_999.999999, reset: "never" as const } };
  const cost = { used: "999999.980000000", limit: "999999.999999000" };
  assert.deepEqual(detailWords(paid, { ...count, cost_usd: cost }), [
    "$999,999.98 / $999,999.999999",
  ]);
});

test("the switch writes disabled and takes it away again", () => {
  const spec = { key: "k", limit: { tokens: 1, reset: "never" as const } };
  assert.deepEqual(switched(spec, false), { ...spec, disabled: true });
  assert.deepEqual(switched({ ...spec, disabled: true }, true), spec);
});

test("a refusal goes to the field it concerns, or to none", () => {
  assert.equal(refusedField("invalid_config", "/limit/tokens"), "limit");
  assert.equal(refusedField("invalid_config", "/limit/usd"), "limit");
  assert.equal(refusedField("invalid_config", "/expires-at"), "expiry");
  assert.equal(refusedField("duplicate_key", "/key"), "key");
  assert.equal(refusedField("invalid_config", "/models"), "models");
  assert.equal(refusedField("invalid_config", "/models/1"), "models");
  assert.equal(refusedField("invalid_config", "/max-concurrent-requests"), "concurrent");
  assert.equal(refusedField("invalid_config", "/requests-per-minute"), "perMinute");
  assert.equal(refusedField("invalid_value", undefined), "key");
  assert.equal(refusedField("invalid_config", undefined), null);
});

test("a report that the page's config cannot explain shows that the config is behind", () => {
  const key = (spec: object) => [
    { id: "a", ord: 0, rev: 1, masked_key: "…9f2a", spec: { key: "$secret", ...spec } },
  ];
  const says = (state: string, limit: number | null = 100) => [
    { ...count, state, tokens: limit === null ? null : { used: 0, limit } },
  ];
  const limited = { limit: { tokens: 100 } };
  const paid = { limit: { usd: 100 } };
  const costs = (limit: string) => [{ ...count, cost_usd: { used: "0.000000000", limit } }];
  const cost = costs("100.000000000");
  const past = { ...limited, "expires-at": iso(at(9)) };
  const off = { ...past, disabled: true };
  assert.equal(isBehind(key(limited), says("ready"), now), false);
  assert.equal(isBehind(key(limited), says("limit_reached"), now), false);
  assert.equal(isBehind(key(past), says("expired"), now), false);
  // Off and expired at once: either word is explained.
  assert.equal(isBehind(key(off), says("disabled"), now), false);
  assert.equal(isBehind(key(off), says("expired"), now), false);
  assert.equal(isBehind(key({}), says("ready", null), now), false);
  assert.equal(isBehind(key(paid), cost, now), false);
  assert.equal(isBehind(key(paid), costs("50.000000000"), now), true);
  assert.equal(isBehind(key(paid), says("ready"), now), true);
  assert.equal(isBehind(key(limited), cost, now), true);
  assert.equal(isBehind(key(limited), says("limit_reached", 50), now), true);
  assert.equal(isBehind(key(limited), says("ready", null), now), true);
  assert.equal(isBehind(key(limited), says("disabled"), now), true);
  assert.equal(isBehind(key(limited), says("expired"), now), true);
  assert.equal(isBehind(key({ ...limited, disabled: true }), says("ready"), now), true);
  assert.equal(isBehind(key(past), says("ready"), now), true);
  // Another set of keys: one added elsewhere, one revoked, and one in the place of another.
  assert.equal(isBehind([], says("ready"), now), true);
  assert.equal(isBehind(key(limited), [], now), true);
  assert.equal(isBehind(key(limited), [{ ...says("ready")[0], id: "b" }], now), true);
  assert.equal(isBehind([], [], now), false);
});
