import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelPrice } from "../../lib/api/modelPrices.ts";
import { priceUnder } from "../../lib/ownPrices.ts";
import { entriesOf } from "../../lib/providerGroups.ts";
import { compatRows } from "./compat.ts";
import { modelRows, type ModelRow } from "./modelConfig.ts";
import { newModels, ownSourcesFirst, pricesBy, priceWords } from "./prices.ts";
import { downModels } from "./serving.ts";

const priced = (input: string, output: string, fields: Partial<ModelPrice> = {}): ModelPrice => {
  const price = { input, output, cache_read: input, cache_write: input };
  return {
    provider: "codex",
    key_group: null,
    model: "gpt-5",
    price,
    origin: "list",
    default: price,
    multiplier: null,
    ...fields,
  };
};
const none = { price: null, origin: null, default: null };

const group = (id: string, models: string[] = []) => ({
  "@id": id,
  name: id,
  "base-url": "https://example.invalid/v1",
  prefix: "team",
  keys: [{ auth_index: id }],
  models: models.map((name) => ({ name })),
});
const entries = entriesOf(
  { "api-keys": { codex: [group("relay")], "openai-compatibility": [group("lab", ["gpt-5"])] } },
  {},
  String,
).flatMap(([, list]) => list);

test("a model has the prices of its accounts and of the groups that can serve it", () => {
  const served = [
    priced("0.375", "3", { key_group: "relay", multiplier: "0.3" }),
    priced("1.25", "10"),
    priced("1", "2", { key_group: "lab", provider: "lab" }),
    priced("9", "9", { provider: "copilot" }),
  ];
  const pricesOf = pricesBy(served, entries);
  const row = { channel: "codex", id: "GPT-5", name: "GPT-5", aliases: [] } as unknown as ModelRow;
  assert.deepEqual(
    pricesOf(row).map((price) => [price.group, price.price?.input]),
    [
      [undefined, "1.25"],
      ["relay", "0.375"],
    ],
  );
  // Asked for with the group's prefix, it is still priced by the provider's own name.
  const [own] = compatRows(entries, undefined, true);
  assert.equal(own?.id, "team/gpt-5");
  assert.deepEqual(
    pricesOf(own).map((price) => price.group),
    ["lab"],
  );
});

test("an alias of several models has the price of each", () => {
  const models = ["a-1", "a-2"].map((name) => ({ name, alias: "fast" }));
  const keys = { "openai-compatibility": [{ ...group("lab"), prefix: "", models }] };
  const labs = entriesOf({ "api-keys": keys }, {}, String).flatMap(([, list]) => list);
  const rows = compatRows(labs, undefined);
  assert.deepEqual(
    rows.map((row) => [row.id, row.upstream, row.upstreams]),
    [["fast", "a-1", ["a-1", "a-2"]]],
  );
  const from = { key_group: "lab", provider: "lab" };
  const served = [
    priced("1", "2", { ...from, model: "a-1" }),
    priced("3", "4", { ...from, model: "a-2" }),
  ];
  const prices = pricesBy(served, labs)(rows[0]);
  assert.deepEqual(
    prices.map(({ model }) => model),
    ["a-1", "a-2"],
  );
  assert.equal(priceWords(prices)?.amount, "$1–3 / $2–4");
});

test("a dialog opened on a row reads the list prices of the row's own sources", () => {
  const served = [priced("9", "9", { provider: "copilot" }), priced("1.25", "10")];
  const row = { channel: "codex", id: "gpt-5", name: "", aliases: [] } as unknown as ModelRow;
  const opened = { ...row, prices: pricesBy(served, entries)(row) };
  assert.equal(priceUnder("gpt-5", ownSourcesFirst(served, opened), [])?.input, 1.25);
});

test("a new model of a group with a prefix has the IDs that the server registers", () => {
  const served = [priced("1", "1", { model: "relay-private", key_group: "relay" })];
  const keys = { codex: [group("relay", ["relay-private"])] };
  const relays = entriesOf({ "api-keys": keys }, {}, String).flatMap(([, list]) => list);
  const rowOf = (isForced: boolean) => {
    const found = newModels(served, relays, () => [], isForced).get("codex") ?? [];
    return modelRows("codex", found, [], ["relay-*"])[0];
  };
  const both = rowOf(false);
  assert.deepEqual([both.id, both.aliases], ["relay-private", ["team/relay-private"]]);
  const forced = rowOf(true);
  assert.deepEqual([forced.id, forced.aliases], ["team/relay-private", []]);
  const downOf = downModels({
    accounts: [],
    entries: relays,
    idsOf: () => [],
    aliasesOf: () => [],
    isPrefixForced: true,
  });
  assert.equal(downOf("codex", forced.id), undefined);
  // It is still excluded and priced by the name without the prefix.
  assert.equal(forced.excludedBy, "relay-*");
  assert.equal(pricesBy(served, relays)(forced).length, 1);
});

test("a served model that no catalog defines is listed under who serves it", () => {
  const listed = { ...group("relay"), models: [{ name: "vendor/x-2026", alias: "x" }] };
  const keys = { codex: [listed], "openai-compatibility": [group("lab", ["lab-1"])] };
  const groups = entriesOf({ "api-keys": keys }, {}, String).flatMap(([, list]) => list);
  const models = [
    priced("1", "1", { model: "GPT-5" }),
    priced("1", "1", { model: "gpt-6" }),
    priced("1", "1", { model: "gpt-6", key_group: "relay" }),
    priced("2", "2", { model: "vendor/x-2026", key_group: "relay" }),
    priced("1", "1", { model: "lab-1", key_group: "lab", provider: "lab" }),
    priced("1", "1", { model: "qwen-1", provider: "qwen" }),
    priced("1", "1", { model: "kimi-1", provider: "kimi" }),
  ];
  const catalogs: Record<string, { id: string }[]> = { codex: [{ id: "gpt-5" }], qwen: [] };
  const found = newModels(models, groups, (provider) => catalogs[provider]);
  assert.deepEqual(
    [...found],
    [
      ["codex", [{ id: "gpt-6" }, { id: "x", upstream: "vendor/x-2026", aliases: ["team/x"] }]],
      ["qwen", [{ id: "qwen-1" }]],
    ],
  );
  // Clients ask for it by its alias, and it is priced by the provider's own name.
  const [, row] = modelRows("codex", found.get("codex") ?? [], [], []);
  assert.deepEqual([row.id, row.key], ["x", "codex/vendor/x-2026"]);
  assert.equal(pricesBy(models, groups)(row)[0]?.price?.input, "2");
});

test("a row says one price, the range of several, or that there is none", () => {
  assert.equal(priceWords([]), undefined);
  assert.deepEqual(priceWords([priced("1", "1", none)]), { amount: "No price" });
  assert.deepEqual(priceWords([priced("3", "15")]), { amount: "$3 / $15", mark: undefined });
  const list = priced("1.25", "10");
  const cheap = priced("0.375", "3", { multiplier: "0.3" });
  assert.deepEqual(priceWords([cheap]), { amount: "$0.375 / $3", mark: "×0.3" });
  assert.deepEqual(priceWords([list, cheap]), {
    amount: "$0.375–1.25 / $3–10",
    mark: undefined,
  });
  assert.equal(priceWords([list, priced("1", "1", none)])?.mark, "Partly without price");
});

test("an own price is said before all else", () => {
  const own = priced("0", "0", { origin: "model", multiplier: "0.3" });
  assert.deepEqual(priceWords([own]), { amount: "$0 / $0", mark: "Custom" });
  assert.equal(priceWords([own, priced("3", "15")])?.mark, "Partly custom");
});
