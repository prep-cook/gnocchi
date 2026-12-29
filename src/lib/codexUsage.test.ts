import { strict as assert } from "node:assert";
import { test } from "node:test";
import { canSpendCredits, codexUsage, subscriptionEnd, usableResets } from "./codexUsage.ts";

const answer = {
  rate_limit: { allowed: false, limit_reached: true },
  credits: {
    has_credits: true,
    unlimited: false,
    overage_limit_reached: false,
    balance: "4555.6345582500",
  },
  spend_control: { reached: false, individual_limit: null },
  rate_limit_reset_credits: { available_count: 0, applicable_available_count: 0 },
};
const withCredits = (credits: object) => codexUsage({ ...answer, credits });

test("the usage answer's credits and resets are read as the provider sends them", () => {
  assert.deepEqual(codexUsage(answer), {
    credits: { isUnlimited: false, balance: 4555.63455825 },
    isSpendStopped: false,
    resets: 0,
  });
});

test("what the provider does not say stays unknown, and is never 0", () => {
  const { credits, resets } = codexUsage({ rate_limit: {} });
  assert.deepEqual([credits, resets], [undefined, undefined]);
  assert.equal(codexUsage({ credits: null, rate_limit_reset_credits: null }).credits, undefined);
  assert.equal(withCredits({ has_credits: true, balance: "many" }).credits, undefined);
});

test("no credits, a balance of 0 and none named are no credits; unlimited needs no balance", () => {
  const none = { isUnlimited: false, balance: 0 };
  assert.deepEqual(withCredits({ has_credits: false, balance: "12" }).credits, none);
  assert.deepEqual(withCredits({ has_credits: true, balance: "0" }).credits, none);
  assert.deepEqual(withCredits({ has_credits: false, balance: null }).credits, none);
  assert.equal(withCredits({ unlimited: true, balance: null }).credits?.isUnlimited, true);
});

test("credits are spent while some are left and nothing the page knows of stops them", () => {
  const usage = codexUsage(answer);
  assert.equal(canSpendCredits(usage), true);
  assert.equal(canSpendCredits(withCredits({ unlimited: true })), true);
  assert.equal(canSpendCredits(withCredits({ has_credits: true, balance: "0" })), false);
  assert.equal(canSpendCredits(codexUsage({})), false);
  const stopped = { ...answer.credits, overage_limit_reached: true };
  assert.equal(canSpendCredits(withCredits(stopped)), false);
  assert.equal(canSpendCredits(codexUsage({ ...answer, spend_control: { reached: true } })), false);
  assert.equal(canSpendCredits({ ...usage, allowed: { value: false, at: 0 } }), false);
  assert.equal(canSpendCredits({ ...usage, allowed: { value: true, at: 0 } }), true);
});

test("the resets that can be used stand by when they expire, those that never do last", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  const credits = [
    { id: "never", status: "available", expires_at: null },
    { id: "late", status: "available", expires_at: "2027-01-20T00:00:00Z" },
    { id: "used", status: "redeemed", expires_at: "2027-01-01T00:00:00Z" },
    { id: "past", status: "available", expires_at: "2026-12-29T11:00:00Z" },
    { id: "soon", status: "available", expires_at: "2027-01-02T00:00:00Z" },
    { status: "available" },
  ];
  assert.deepEqual(usableResets({ credits }, now), [
    { id: "soon", expires: Date.parse("2027-01-02T00:00:00Z") },
    { id: "late", expires: Date.parse("2027-01-20T00:00:00Z") },
    { id: "never", expires: Infinity },
  ]);
  assert.deepEqual(usableResets({}, now), []);
});

test("a subscription ends at a date, in seconds or in ms; anything else is unknown", () => {
  const end = Date.parse("2027-01-20T00:00:00Z");
  for (const active_until of ["2027-01-20T00:00:00Z", end, end / 1000])
    assert.equal(subscriptionEnd({ active_until }), end);
  for (const active_until of [undefined, null, "", "later", 0, 1e20, {}])
    assert.equal(subscriptionEnd({ active_until }), undefined);
});
