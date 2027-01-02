// The journeys through client keys: each limit is set on the page, reached by requests, and raised.
import assert from "node:assert/strict";
import { dialog, rows, shows } from "../flows-kit.mjs";
import { choose, gone, MODEL, press, relay } from "./kit.mjs";

const SECOND = "real-model-2";
const row = (page) => rows(page).filter({ hasText: "laptop" });
/** The field alone: a group around it has the same name. A number with a unit adds "number". */
const field = (page, label) =>
  dialog(page)
    .getByLabel(new RegExp(`^${label}( number)?$`))
    .and(page.locator("input"));

async function typeNumber(page, label, text) {
  await field(page, label).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
  await page.keyboard.press("Tab");
}

async function typeModel(page, name) {
  await dialog(page).getByRole("combobox", { name: "Allowed models" }).fill(name);
  await page.keyboard.press("Tab");
}

/** Adds the key "laptop", with what `limit` sets in the form, and resolves with it as it was copied. */
async function addKey(page, limit) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Add key", exact: true }).first().click();
  await dialog(page).getByRole("textbox", { name: /^Name/ }).fill("laptop");
  await limit?.();
  await press(dialog(page), "Add and copy");
  await gone(page);
  await row(page).waitFor();
  return page.evaluate(() => navigator.clipboard.readText());
}

async function editKey(page, change) {
  await row(page).getByRole("button", { name: /^Edit: laptop/ }).click();
  await change();
  await press(dialog(page), "Save");
  await gone(page);
}

/** Sends requests until one is refused, `most` at the most, and resolves with that answer. */
async function exhaust(ask, key, most) {
  for (let sent = 0; sent < most; sent++) {
    const answer = await ask(key, MODEL);
    if (answer.status !== 200) return { ...answer, sent };
  }
  throw new Error(`no limit after ${most} requests`);
}

const error = ({ text }) => JSON.parse(text).error;
const models = [{ name: MODEL }, { name: SECOND }];

export const keyJourneys = {
  async "client keys: a key is named, shown, copied, switched off and on, and revoked"(env) {
    const { open, ask, configure, provider } = env;
    await configure([relay(provider)]);
    const page = await open("clients");
    const key = await addKey(page);
    assert.equal((await ask(key, MODEL)).status, 200);

    await editKey(page, () => dialog(page).getByRole("textbox", { name: /^Name/ }).fill("laptop two"));
    await row(page).getByText("laptop two").first().waitFor();
    await row(page).getByRole("button", { name: /^Show: / }).click();
    await row(page).getByText(key, { exact: true }).first().waitFor();
    await page.evaluate(() => navigator.clipboard.writeText("before"));
    await row(page).getByRole("button", { name: /^Copy: / }).click();
    await shows(page, "Copied.");
    // Not `equal`, which prints both when they differ.
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(copied === key, "Copy did not put the key in the clipboard");

    const toggle = row(page).getByRole("switch");
    await toggle.click();
    await row(page).getByText("Off", { exact: true }).waitFor();
    const off = await ask(key, MODEL);
    assert.deepEqual([off.status, error(off).message], [401, "API key is disabled"]);
    await toggle.click();
    await row(page).getByText("Usable", { exact: true }).waitFor();
    assert.equal((await ask(key, MODEL)).status, 200);

    // Another key stays, without which the server would let everyone in.
    await configure([{ op: "put", kind: "client-key", id: "other", spec: { key: "sk-other-0123456789" } }]);
    await page.reload();
    await row(page).getByRole("button", { name: /^Revoke: / }).click();
    await press(dialog(page), "Revoke");
    await row(page).waitFor({ state: "detached" });
    assert.equal((await ask(key, MODEL)).status, 401);
  },

  async "client keys: a key's models and requests per minute are limited, then freed"(env) {
    const { open, ask, configure, provider, listed } = env;
    await configure([relay(provider, { models })]);
    const page = await open("clients");
    const key = await addKey(page, async () => {
      await typeModel(page, MODEL);
      await typeNumber(page, "Rate limit", "2");
    });
    assert.deepEqual((await listed(key)).ids, [MODEL]);
    const other = await ask(key, SECOND);
    assert.deepEqual([other.status, error(other).type], [403, "permission_error"]);
    const refused = await exhaust(ask, key, 3);
    assert.deepEqual([refused.sent, refused.status], [2, 429]);
    assert.equal(error(refused).message, "API key has too many requests per minute");
    assert.ok(Number(refused.headers.get("retry-after")) > 0);
    await editKey(page, async () => {
      await typeModel(page, SECOND);
      await typeNumber(page, "Rate limit", "50");
    });
    assert.equal((await ask(key, MODEL)).status, 200);
    assert.equal((await ask(key, SECOND)).status, 200);
  },

  async "client keys: a token limit is reached, shown and raised"(env) {
    const { open, ask, configure, provider } = env;
    await configure([relay(provider)]);
    const page = await open("clients");
    const key = await addKey(page, async () => {
      await typeNumber(page, "Usage limit", "2");
      await choose(page, "Usage limit unit", "K");
    });
    // Each request uses 1,500 tokens.
    const refused = await exhaust(ask, key, 3);
    assert.deepEqual([refused.sent, refused.status], [2, 429]);
    assert.equal(error(refused).code, "insufficient_quota");
    await page.reload();
    await row(page).getByText("Limit reached").waitFor();
    await row(page).getByText("3K of 2K tokens").waitFor();
    await editKey(page, () => typeNumber(page, "Usage limit", "5"));
    assert.equal((await ask(key, MODEL)).status, 200);
    await row(page).getByText("Usable", { exact: true }).waitFor();
  },

  async "client keys: a cost limit is reached, shown and raised"(env) {
    const { open, ask, configure, provider } = env;
    // A request costs 1,000 x $10 and 500 x $20 per million tokens: two cents.
    const price = { match: MODEL, input: 10, output: 20 };
    await configure([relay(provider), { op: "set", path: "model-prices", value: [price] }]);
    const page = await open("clients");
    const key = await addKey(page, async () => {
      await dialog(page).getByRole("radio", { name: "Cost", exact: true }).click();
      await typeNumber(page, "Usage limit", "0.03");
    });
    const refused = await exhaust(ask, key, 3);
    assert.deepEqual([refused.sent, refused.status], [2, 429]);
    assert.equal(error(refused).message, "The API key has reached its USD limit.");
    await page.reload();
    await row(page).getByText("$0.04 / $0.03").waitFor();
    await editKey(page, () => typeNumber(page, "Usage limit", "1"));
    assert.equal((await ask(key, MODEL)).status, 200);
  },

  async "client keys: a key that has expired is refused until its date is moved"(env) {
    const { open, ask, configure, provider, manage } = env;
    await configure([relay(provider)]);
    const page = await open("clients");
    const key = await addKey(page, () => choose(page, "Expires", "in 7 days"));
    await row(page).getByText("in 7 days").waitFor();
    assert.equal((await ask(key, MODEL)).status, 200);
    // The page takes no day of the past, so another client sets one.
    const { body } = await manage("GET", "/admin/v0/config/resources/client-key");
    const { id, spec } = body.resources[0];
    await configure([
      { op: "put", kind: "client-key", id, description: "laptop", spec: { ...spec, "expires-at": "2026-01-01T00:00:00Z" } },
    ]);
    const refused = await ask(key, MODEL);
    assert.deepEqual([refused.status, error(refused).message], [401, "API key has expired"]);
    await page.reload();
    await row(page).getByText("Expired").first().waitFor();
    await editKey(page, () => choose(page, "Expires", "Never"));
    assert.equal((await ask(key, MODEL)).status, 200);
  },
};
