import { strict as assert } from "node:assert";
import { test } from "node:test";
import { afterUse } from "./accountUsage.ts";
import { claudePlan, claudeResets, organizationOf } from "./claudeUsage.ts";

test("the plan is the active team's, else the tier's, else the account's", () => {
  const team = { organization_type: "claude_team", subscription_status: "active" };
  const max = { rate_limit_tier: "default_claude_max_20x" };
  const plans = [
    { organization: { ...team, ...max } },
    { organization: { ...team, ...max, subscription_status: "canceled" } },
    { organization: { rate_limit_tier: "default_claude_max_5x" } },
    { organization: { rate_limit_tier: "default" }, account: { has_claude_max: true } },
    { account: { has_claude_max: false, has_claude_pro: true } },
    { account: { has_claude_max: false, has_claude_pro: false } },
  ].map(claudePlan);
  assert.deepEqual(plans, ["Team", "Max 20x", "Max 5x", "Max", "Pro", "Free"]);
});

test("a profile that names no plan is unknown, and never Free", () => {
  for (const profile of [
    {},
    { account: {} },
    { account: { has_claude_pro: false } },
    { account: "later", organization: [] },
  ])
    assert.equal(claudePlan(profile), undefined);
  assert.equal(organizationOf({ organization: { uuid: "org" } }), "org");
  assert.equal(organizationOf({ organization: null }), "");
});

const now = Date.parse("2026-12-29T12:00:00Z");
const grant = {
  id: "one",
  resets_total: 1,
  resets_left: 1,
  ends_at: "2027-01-10T00:00:00Z",
  paused: false,
  usable_now: true,
  use_requires_limit: true,
};
const program = (grants: unknown, more: object = {}) =>
  claudeResets({ cedar_ember: { eligible: true, at_limit: true, grants, ...more } }, now);

test("the resets left are counted over their grants, the first to expire at the front", () => {
  const { resets, list } = program([
    { ...grant, id: "late", resets_left: 2, ends_at: null },
    grant,
    { ...grant, id: "used", resets_left: 0 },
    { ...grant, id: "past", ends_at: "2026-12-01T00:00:00Z" },
  ]);
  assert.equal(resets, 3);
  const one = { id: "one", expires: Date.parse("2027-01-10T00:00:00Z"), left: 1 };
  assert.deepEqual(list, [one, { id: "late", expires: Infinity, left: 2 }]);
  assert.deepEqual(afterUse(list, "late"), {
    resets: 2,
    list: [one, { id: "late", expires: Infinity, left: 1 }],
  });
  assert.deepEqual(afterUse([one], "one"), { resets: 0, list: [] });
});

test("a reset waits for the limit, also where the provider does not say that it needs one", () => {
  const waits = (each: object, more?: object) =>
    program([{ ...grant, ...each }], more).list?.[0].waits;
  assert.equal(waits({}), undefined);
  assert.equal(waits({}, { at_limit: false }), "limit");
  assert.equal(waits({ use_requires_limit: undefined }, { at_limit: undefined }), "limit");
  assert.equal(waits({ use_requires_limit: false }, { at_limit: false }), undefined);
  assert.equal(waits({ paused: true }), "other");
  assert.equal(waits({ usable_now: false }), "other");
  assert.equal(waits({ usable_now: undefined }), "other");
});

test("an account that gets no resets has none; an unknown answer says nothing", () => {
  assert.deepEqual(program([grant], { eligible: false }), { resets: 0, list: [] });
  assert.deepEqual(program([]), { resets: 0, list: [] });
  for (const answer of [{}, { cedar_ember: null }, { cedar_ember: "later" }, { cedar_ember: {} }])
    assert.deepEqual(claudeResets(answer, now), {});
  assert.deepEqual(program("later"), {});
  assert.deepEqual(program([{ name: "one" }, null]), {});
});
