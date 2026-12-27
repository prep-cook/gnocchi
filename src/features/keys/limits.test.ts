import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dayOf,
  detailWords,
  draftOf,
  expiryWords,
  isBehind,
  modelChoices,
  namesKept,
  percentUsed,
  refusedField,
  resetWords,
  specOf,
  stateOf,
  switched,
  usedWords,
  type LimitDraft,
} from "./limits.ts";

/** Noon of a day, here: the tests hold in every time zone. */
const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).getTime();
const now = at(10);
const iso = (time: number) => new Date(time).toISOString();
const none: LimitDraft = draftOf();

test("each of the server's states has its look, and an unread or unknown one none", () => {
  const looks = ["ready", "limit_reached", "expired", "disabled"].map((s) => stateOf(s)?.look);
  assert.deepEqual(looks, ["ready", "attention", "waiting", "off"]);
  assert.equal(stateOf("limit_reached")?.word(), "Limit reached");
  assert.equal(stateOf(undefined), null);
  assert.equal(stateOf("toString"), null);
});

test("used of limit is a whole percent up to 100, and unread use is not zero", () => {
  assert.equal(percentUsed(0, 8), 0);
  assert.equal(percentUsed(7, 8), 87);
  assert.equal(percentUsed(12, 8), 100);
  // 29 / 100 * 100 is a little under 29.
  assert.equal(percentUsed(29, 100), 29);
  assert.equal(percentUsed(0, 0), 100);
  assert.equal(usedWords(1_200_000, 5_000_000), "1.2M of 5M tokens");
  assert.equal(usedWords(null, 500), "— of 500 tokens");
});

test("an expiry reads as days left, today, or the day once it has passed", () => {
  assert.equal(expiryWords(undefined, now), "Never");
  assert.equal(expiryWords(iso(at(10, 23)), now), "Today");
  assert.equal(expiryWords(iso(at(11, 1)), now), "in 1 day");
  assert.equal(expiryWords(iso(at(22)), now), "in 12 days");
  assert.equal(expiryWords(iso(at(7)), now), "Jan 7, 2027");
});

test("a reset is said as its date, and a count that never starts anew says nothing", () => {
  assert.equal(resetWords(iso(at(16))), "Resets on Jan 16, 2027");
  assert.equal(resetWords(null), undefined);
  assert.equal(resetWords(undefined), undefined);
});

test("an empty form adds nothing to the key, and a filled one a limit and an expiry", () => {
  assert.deepEqual(specOf({ key: "k" }, none, now), { key: "k" });
  const filled: LimitDraft = { ...none, tokens: 500, reset: "month", span: "7" };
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
  const moved = specOf(stored, { ...draftOf(stored), tokens: 10, date: "2027-01-25" }, now);
  assert.deepEqual(moved.limit, { tokens: 10, reset: "week", window: "x" });
  assert.equal(dayOf(moved["expires-at"] ?? ""), "2027-01-25");
  assert.deepEqual(specOf(stored, none, now), { key: "$secret", disabled: true, note: "kept" });
});

test("a limit that never resets is written with its period, which the server requires", () => {
  const spec = specOf({ key: "k" }, { ...none, tokens: 500 }, now);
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

test("a name is kept once in any casing, without blanks around it", () => {
  assert.deepEqual(namesKept([" Claude-* ", "claude-*", "", "  ", "o3"]), ["Claude-*", "o3"]);
});

test("the model field offers what was typed first, spelled as served where it is one", () => {
  const served = ["GPT-5-mini", "gpt-5", "claude-x"];
  assert.deepEqual(modelChoices(served, ""), served);
  assert.deepEqual(modelChoices(served, " gpt-5 "), ["gpt-5", "GPT-5-mini"]);
  assert.deepEqual(modelChoices(served, "Claude-X"), ["claude-x"]);
  assert.deepEqual(modelChoices(served, "gpt"), ["gpt", "GPT-5-mini", "gpt-5"]);
  assert.deepEqual(modelChoices(served, "claude-*"), ["claude-*"]);
});

test("the tooltip names the reset and what limits requests, and nothing for a key without", () => {
  assert.deepEqual(detailWords({ key: "k" }, null), []);
  const spec = {
    key: "k",
    models: ["a", "b"],
    "max-concurrent-requests": 2,
    "requests-per-minute": 1_000,
  };
  assert.deepEqual(detailWords(spec, iso(at(16))), [
    "Resets on Jan 16, 2027",
    "Allowed models: a and b",
    "Requests at once: 2",
    "Requests per minute: 1,000",
  ]);
});

test("the switch writes disabled and takes it away again", () => {
  const spec = { key: "k", limit: { tokens: 1, reset: "never" as const } };
  assert.deepEqual(switched(spec, false), { ...spec, disabled: true });
  assert.deepEqual(switched({ ...spec, disabled: true }, true), spec);
});

test("a refusal goes to the field it concerns, or to none", () => {
  assert.equal(refusedField("invalid_config", "/limit/tokens"), "tokens");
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
  const says = (state: string, limit: number | null = 100) => [{ id: "a", state, limit }];
  const limited = { limit: { tokens: 100 } };
  const past = { ...limited, "expires-at": iso(at(9)) };
  const off = { ...past, disabled: true };
  assert.equal(isBehind(key(limited), says("ready"), now), false);
  assert.equal(isBehind(key(limited), says("limit_reached"), now), false);
  assert.equal(isBehind(key(past), says("expired"), now), false);
  // Off and expired at once: either word is explained.
  assert.equal(isBehind(key(off), says("disabled"), now), false);
  assert.equal(isBehind(key(off), says("expired"), now), false);
  assert.equal(isBehind(key({}), says("ready", null), now), false);
  assert.equal(isBehind(key(limited), says("limit_reached", 50), now), true);
  assert.equal(isBehind(key(limited), says("ready", null), now), true);
  assert.equal(isBehind(key(limited), says("disabled"), now), true);
  assert.equal(isBehind(key(limited), says("expired"), now), true);
  assert.equal(isBehind(key({ ...limited, disabled: true }), says("ready"), now), true);
  assert.equal(isBehind(key(past), says("ready"), now), true);
  assert.equal(isBehind([], says("ready"), now), false);
});
