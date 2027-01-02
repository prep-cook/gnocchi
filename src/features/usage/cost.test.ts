import assert from "node:assert/strict";
import { test } from "node:test";
import type { UsageCost, UsageCosts } from "../../lib/api/observability.ts";
import { makerOf } from "../../lib/modelMaker.ts";
import {
  cachedShare,
  costWords,
  daysOf,
  groupOf,
  isPartlyPriced,
  missingCost,
  nameOf,
  rangeOf,
  spanTo,
} from "./cost.ts";

const sum = (own: Partial<UsageCost>): UsageCost => ({
  requests: 1,
  input_tokens: 100,
  cached_input_tokens: 40,
  cache_write_tokens: 10,
  output_tokens: 7,
  cost_usd: "1.500000000",
  unpriced_tokens: 0,
  ...own,
});

test("tokens without a price are never an amount of zero", () => {
  const none = sum({ cost_usd: "0.000000000", unpriced_tokens: 107 });
  assert.equal(costWords(none), "No price");
  assert.equal(isPartlyPriced(none), false);
  const part = sum({ unpriced_tokens: 50 });
  assert.equal(costWords(part), "$1.50");
  assert.equal(isPartlyPriced(part), true);
  assert.equal(isPartlyPriced(sum({})), false);
  // A counted zero stays one.
  assert.equal(costWords(sum({ input_tokens: 0, output_tokens: 0, cost_usd: "0" })), "$0.00");
});

test("a period of free models has a cost to draw, one without prices or requests has none", () => {
  const free = { cost_usd: "0.000000000" };
  assert.equal(missingCost(sum(free)), undefined);
  assert.equal(missingCost(sum({ ...free, unpriced_tokens: 50 })), undefined);
  const unpriced = missingCost(sum({ ...free, unpriced_tokens: 107 }));
  const unused = missingCost(sum({ ...free, requests: 0, input_tokens: 0, output_tokens: 0 }));
  assert.ok(unpriced && unused);
  assert.notEqual(unpriced, unused);
});

test("the cached share is of the input, and unknown without any", () => {
  assert.equal(cachedShare(sum({})), 0.4);
  assert.equal(cachedShare(sum({ input_tokens: 0, cached_input_tokens: 0 })), null);
});

test("every day of the span has its bar, also one without usage", () => {
  const costs: UsageCosts = {
    ...sum({}),
    from: "2026-02-27",
    to: "2026-03-02",
    group: "day",
    prices_as_of: "2026-01-01",
    rows: [
      { ...sum({}), value: "2026-02-27" },
      { ...sum({ cost_usd: "0.0", unpriced_tokens: 107 }), value: "2026-03-02" },
    ],
  };
  assert.deepEqual(
    daysOf(costs).map(({ tick, amount, cost, tokens }) => [tick, amount, cost, tokens]),
    [
      ["2/27", 1.5, "$1.50", "107"],
      ["2/28", 0, "$0.00", "0"],
      ["3/1", 0, "$0.00", "0"],
      ["3/2", 0, "No price", "107"],
    ],
  );
  assert.equal(daysOf(costs)[0]?.date, "Feb 27, 2026");
});

test("a span counts its last day", () => {
  assert.deepEqual(spanTo("2026-03-02", 7), { from: "2026-02-24", to: "2026-03-02" });
  assert.deepEqual(spanTo("2026-12-27", 90), { from: "2026-09-29", to: "2026-12-27" });
});

test("an address with an unknown range or group shows the default", () => {
  assert.deepEqual(
    [rangeOf("7"), rangeOf("90"), rangeOf("8"), rangeOf(undefined)],
    [7, 90, 30, 30],
  );
  assert.deepEqual([groupOf("model"), groupOf("day")], ["model", "provider"]);
});

test("a row is named as the other pages name it", () => {
  const id = "3f2a91bc-5d0e-4c1b-8a77-0b6d2e9c4f15";
  const keys = [{ id: "a", description: "CI", masked_key: "…77aa" }];
  assert.equal(nameOf("client_key", "a", keys), "CI");
  assert.equal(nameOf("client_key", "", keys), "No key");
  assert.equal(nameOf("client_key", id, keys), "Deleted key 3f2a91bc");
  // With the keys unread, nothing says that it was deleted.
  assert.equal(nameOf("client_key", id, undefined), "3f2a91bc");
  assert.equal(nameOf("provider", "claude", keys), "Claude");
  assert.equal(nameOf("provider", "openai-compatible-relay", keys), "relay");
  assert.equal(nameOf("model", "other", keys), "Other models");
  assert.equal(nameOf("model", "gpt-5", keys), "gpt-5");
});

test("a group named like a member of every object keeps its name", () => {
  assert.equal(nameOf("provider", "openai-compatible-constructor", []), "constructor");
});

test("a model carries its maker's mark, and an unknown name none", () => {
  const makers = ["claude-opus-4-1", "GPT-5", "o3-mini", "grok-4", "sonnet"].map(makerOf);
  assert.deepEqual(makers, ["claude", "openai", "openai", "xai", ""]);
});
