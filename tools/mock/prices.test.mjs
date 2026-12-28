import assert from "node:assert/strict";
import { test } from "node:test";
import { modelPrices, priceList, priceProblem } from "./prices.mjs";

const START = Date.parse("2026-12-27T08:00:00Z");
const catalogs = { claude: ["claude-opus-4-1", "claude-sonnet-4-5"], codex: ["gpt-5"] };

test("an own price replaces the list's, a group multiplies both, and its own price neither", () => {
  const group = {
    "@id": "g",
    keys: [{}],
    prices: { multiplier: 0.3, models: [{ match: "gpt-5", output: 0 }] },
  };
  const config = {
    "model-prices": [{ match: "claude-opus-*", input: 10 }],
    "api-keys": { claude: [{ ...group, "@id": "c" }], codex: [group] },
  };
  const { models } = modelPrices(config, ["claude"], catalogs, START);
  assert.deepEqual(
    models.map((row) => [row.key_group, row.model, row.price.input, row.price.output, row.origin]),
    [
      [null, "claude-opus-4-1", "10", "75", "model"],
      [null, "claude-sonnet-4-5", "3", "15", "list"],
      ["c", "claude-opus-4-1", "3", "22.5", "model"],
      ["c", "claude-sonnet-4-5", "0.9", "4.5", "list"],
      ["g", "gpt-5", "0.375", "0", "key_group"],
    ],
  );
  assert.equal(models[0].default.input, "15");
});

test("a cache price that the list does not name is null there, and the input's in the price", () => {
  const { models } = modelPrices({}, ["codex"], catalogs, START);
  assert.deepEqual([models[0].default.cache_write, models[0].price.cache_write], [null, "1.25"]);
});

test("the list says where it is from, and a source that is down keeps the one read before", () => {
  const list = (prices) => priceList({ models: { prices } }, START);
  assert.equal(list("").source, "https://models.dev/api.json");
  assert.equal(list("off").updated_at, null);
  assert.equal(list("https://down.example/prices.json").error, "connection timed out");
});

test("a price the server would refuse is found by its path", () => {
  assert.equal(priceProblem({ "model-prices": [{ match: "a", input: 1 }] }), undefined);
  assert.equal(
    priceProblem({ "model-prices": [{ match: "a", input: -1 }] }),
    "/model-prices/0/input",
  );
  const groups = { codex: [{ prices: { multiplier: 1001 } }] };
  assert.equal(priceProblem({ "api-keys": groups }), "/api-keys/codex/0/prices/multiplier");
});
