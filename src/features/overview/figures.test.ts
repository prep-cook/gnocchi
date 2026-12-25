import { strict as assert } from "node:assert";
import { test } from "node:test";
import { entriesOf } from "../../lib/providerGroups.ts";
import { figuresOf } from "./figures.ts";

const config = { "api-keys": { claude: [{ "@id": "a", keys: [{ auth_index: "good" }] }] } };
const entries = entriesOf(config, {}, String).flatMap(([, list]) => list);
const shown = (...args: Parameters<typeof figuresOf>) =>
  figuresOf(...args).map(({ value }) => value);

test("requests and the failure rate are unknown without a history, zero with a quiet one", () => {
  const quiet = { total: [0], failed: [0], times: ["14:50-15:00"] };
  for (const traffic of [undefined, null, { total: [], failed: [], times: [] }])
    assert.deepEqual(shown([], [], traffic).slice(2), [null, null]);
  // A rate of no requests is not a rate; the count of them is zero.
  assert.deepEqual(shown([], [], quiet).slice(2), ["0", null]);
  const busy = { total: [4], failed: [1], times: ["14:50-15:00"] };
  assert.deepEqual(shown([], [], busy).slice(2), ["4", "25.0%"]);
});

test("with no accounts and the configuration unread, what can serve is unknown", () => {
  assert.equal(shown([], undefined, null)[0], null);
  assert.equal(shown([], [], null)[0], "0 / 0");
});

test("with API keys only, the accounts figure counts the key groups and says so", () => {
  const [ready] = figuresOf([], entries, null);
  assert.equal(ready.value, "1 / 1");
  assert.equal(ready.note, "1 provider, by API key group");
});
