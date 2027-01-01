// The journeys through Models: each rule is added on the page, seen in a request, and removed again.
import assert from "node:assert/strict";
import { dialog, rows, shows } from "../flows-kit.mjs";
import {
  ACCOUNT_MODEL as SERVED,
  choose,
  CLIENT,
  clientKey,
  gone,
  listedUnder,
  MODEL,
  press,
  relay,
  textbox,
} from "./kit.mjs";

const CLAUDE = "claude-sonnet-4-5-20250929";

/** Opens Models with an account, as an alias or an exclusion holds for a provider's accounts. */
async function withAccount({ open, configure, addAccount }) {
  await configure([clientKey]);
  await addAccount("first");
  const page = await open("models");
  await listedUnder(page, "Available", SERVED);
  return page;
}

const rulesTab = (page) => press(page, "Aliases and exclusions");

async function remove(page, row, action, confirm) {
  await row.getByRole("button", { name: action }).click();
  await press(dialog(page), confirm);
  await row.waitFor({ state: "detached" });
}

/** Excludes `model` of the provider `name` on the page, and allows it again. */
async function excluded({ ask, listed }, page, name, model) {
  assert.equal((await ask(CLIENT, model)).status, 200);
  await press(page, "Exclude model");
  await dialog(page).getByRole("button", { name: /^Provider/ }).click();
  await page.getByRole("option", { name, exact: true }).click();
  await dialog(page).getByRole("combobox", { name: "Model" }).fill(model);
  await page.getByRole("option", { name: model, exact: true }).click();
  await press(dialog(page), "Exclude");
  await gone(page);
  assert.ok(!(await listed(CLIENT)).ids.includes(model));
  assert.equal((await ask(CLIENT, model)).status, 404);
  await rulesTab(page);
  const row = rows(page).filter({ hasText: model }).filter({ hasText: "Hidden and refused" });
  await row.waitFor();
  await remove(page, row, /^Remove/, "Allow again");
  assert.ok((await listed(CLIENT)).ids.includes(model));
  assert.equal((await ask(CLIENT, model)).status, 200);
}

const field = (page, name) => dialog(page).getByRole("spinbutton", { name, exact: true });

/** What the server counted for all requests: their cost, and the tokens that had no price. */
async function counted(manage) {
  const { body } = await manage("GET", "/admin/v0/usage/costs");
  return [body.requests, Number(body.cost_usd), body.unpriced_tokens];
}

export const modelJourneys = {
  async "models: an alias serves, is undone, and is removed"(env) {
    const { ask, listed, provider } = env;
    const page = await withAccount(env);
    const add = async (alias) => {
      await press(page, "Add alias");
      await dialog(page).getByRole("combobox", { name: "Model" }).fill(SERVED);
      await page.getByRole("option", { name: SERVED, exact: true }).click();
      await textbox(dialog(page), "Alias").fill(alias);
      await press(dialog(page), "Add");
      await gone(page);
    };
    await add("fast");
    assert.ok((await listed(CLIENT)).ids.includes("fast"));
    assert.equal((await ask(CLIENT, "fast")).status, 200);
    const real = provider.received.at(-1).model;
    await ask(CLIENT, SERVED);
    assert.equal(real, provider.received.at(-1).model);

    // Undo puts the configuration back to the revision from before the alias.
    await press(page, "Undo");
    await shows(page, "Change undone.");
    assert.ok(!(await listed(CLIENT)).ids.includes("fast"));
    await add("fast");
    await rulesTab(page);
    const row = rows(page).filter({ hasText: "fast" });
    await remove(page, row, "Remove: fast", "Remove alias");
    assert.ok(!(await listed(CLIENT)).ids.includes("fast"));
    assert.equal((await ask(CLIENT, "fast")).status, 404);
  },

  async "models: a model excluded for accounts is refused until the rule is removed"(env) {
    await excluded(env, await withAccount(env), "Kimi", SERVED);
  },

  async "models: a model excluded for a key group is refused until the rule is removed"(env) {
    const { open, configure, provider } = env;
    // The address lists models of its own, so the group names the one this journey needs.
    const group = {
      "base-url": provider.url,
      keys: [{ "api-key": "provider-key-1" }],
      models: [{ name: CLAUDE }],
    };
    await configure([clientKey, { op: "set", path: "api-keys/claude", value: [group] }]);
    const page = await open("models");
    await listedUnder(page, "Available", CLAUDE);
    await excluded(env, page, "Claude", CLAUDE);
  },

  async "models: an own price is what a request costs, until it is removed"(env) {
    const { open, ask, configure, provider, manage } = env;
    await configure([clientKey, relay(provider)]);
    const page = await open("models");
    await listedUnder(page, "Available", MODEL);
    const row = rows(page).filter({ hasText: MODEL }).first();
    const edit = () => row.getByRole("button", { name: `Set price: ${MODEL}` }).click();
    await edit();
    await field(page, "Input").fill("10");
    await field(page, "Output").fill("20");
    await press(dialog(page), "Save price");
    await gone(page);
    await row.getByText("$10 / $20", { exact: true }).waitFor();
    await ask(CLIENT, MODEL);
    // 1,000 tokens at $10 and 500 at $20 per million.
    assert.deepEqual(await counted(manage), [1, 0.02, 0]);
    await edit();
    await press(dialog(page), "Use the list price");
    await gone(page);
    await row.getByText("No price", { exact: true }).waitFor();
    await ask(CLIENT, MODEL);
    assert.deepEqual(await counted(manage), [2, 0.02, 1_500]);
  },

  async "models: a payload rule changes what the provider gets, until it is removed"(env) {
    const { open, ask, configure, provider } = env;
    await configure([clientKey, relay(provider)]);
    const page = await open("models?view=payload");
    /** What the provider gets of a request without a temperature, and of one with 0.1. */
    const sent = async () => {
      const got = [];
      for (const more of [{}, { temperature: 0.1 }]) {
        assert.equal((await ask(CLIENT, MODEL, { more })).status, 200);
        got.push(provider.received.at(-1).body.temperature);
      }
      return got;
    };
    for (const [action, value, got] of [
      ["Add if missing", "0.5", [0.5, 0.1]],
      ["Always set", "0.7", [0.7, 0.7]],
      ["Remove", null, [undefined, undefined]],
    ]) {
      await press(page, "Add rule");
      await choose(page, "Action", action);
      await textbox(dialog(page), "Field").fill("temperature");
      if (value) await textbox(dialog(page), "Value").fill(value);
      await press(dialog(page), "Add");
      await gone(page);
      assert.deepEqual(await sent(), got, action);
      const row = rows(page).filter({ hasText: "temperature" });
      await remove(page, row, /^Remove rule: /, "Remove");
      assert.deepEqual(await sent(), [undefined, 0.1]);
    }
  },
};
