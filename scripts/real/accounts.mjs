// The journeys through accounts: their files, their fields, and a selection of them.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bar, card, keyRow } from "../flows-accounts.mjs";
import { dialog, shows, until } from "../flows-kit.mjs";
import {
  ACCOUNT_MODEL as SERVED,
  accountFile as fileOf,
  CLIENT,
  clientKey,
  gone,
  keyOf,
  MODEL,
  press,
  relay,
  textbox,
} from "./kit.mjs";

const kimi = (page) => card(page, "Kimi");

/** Chooses files for an upload, by their names and texts. */
const upload = (page, files) =>
  page.locator('input[type="file"]').setInputFiles(
    Object.entries(files).map(([name, text]) => ({
      name,
      mimeType: "application/json",
      buffer: Buffer.from(text),
    })),
  );

/** Uploads good accounts by name and waits for their rows. */
async function add(page, provider, names) {
  const texts = names.map((name) => [`${name}.json`, JSON.stringify(fileOf(provider, name))]);
  await upload(page, Object.fromEntries(texts));
  for (const name of names) await rowOf(page, name).waitFor();
}

const rowOf = (page, name) => keyRow(kimi(page), `${name}@example.invalid`);

/** Opens the details of an account with its folded settings. */
async function details(page, name) {
  await rowOf(page, name).getByRole("link").first().click();
  await textbox(page, "Note").waitFor();
  const more = page.getByRole("button", { name: "More settings" });
  await until(async () => {
    if (await textbox(page, "Proxy address").isVisible()) return true;
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    return false;
  }, "the folded settings");
}

async function save(page) {
  const answered = page.waitForResponse((response) => response.request().method() === "PATCH");
  await press(page, "Save");
  await answered;
  await page.getByRole("button", { name: "Save", exact: true, disabled: true }).waitFor();
}

/** The tokens that `count` requests brought to the provider. */
async function tokensOf({ ask, provider }, count) {
  const before = provider.received.length;
  for (let i = 0; i < count; i++) assert.equal((await ask(CLIENT, SERVED)).status, 200);
  return new Set(provider.received.slice(before).map(keyOf));
}

export const accountJourneys = {
  async "accounts: files are uploaded, replaced, downloaded and deleted"(env) {
    const { open, ask, configure, provider, listed } = env;
    await configure([clientKey]);
    const page = await open("accounts");
    const good = JSON.stringify(fileOf(provider, "first"));
    await upload(page, { "first.json": good, "broken.json": "{not json" });
    await shows(page, "not a JSON file");
    await rowOf(page, "first").waitFor();
    assert.equal(await kimi(page).getByRole("link", { name: /@example/ }).count(), 1);
    assert.ok((await listed(CLIENT)).ids.includes(SERVED));
    assert.deepEqual(await tokensOf(env, 1), new Set(["token-first"]));

    // The same name again replaces the credentials, after a question.
    const next = JSON.stringify({ ...fileOf(provider, "first"), access_token: "token-next" });
    await upload(page, { "first.json": next });
    await shows(dialog(page), /Already on the server: first\.json/);
    await press(dialog(page), "Replace");
    await gone(page);
    await until(
      async () => (await ask(CLIENT, SERVED)) && keyOf(provider.received.at(-1)) === "token-next",
      "the new token in use",
    );

    await rowOf(page, "first").getByRole("link").first().click();
    await textbox(page, "Note").waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), "first.json");
    const held = JSON.parse(await readFile(await download.path(), "utf8"));
    // The server writes into the file that the account is on.
    assert.deepEqual(held, { ...JSON.parse(next), disabled: false });

    await press(page, "Delete");
    await press(dialog(page), "Delete");
    await rowOf(page, "first").waitFor({ state: "detached" });
    assert.deepEqual((await listed(CLIENT)).ids, []);
  },

  async "accounts: each field of an account acts on its requests"(env) {
    const { open, ask, configure, provider, listed } = env;
    await configure([
      clientKey,
      { op: "set", path: "routing/session-affinity", value: false },
      { op: "set", path: "routing/strategy", value: "round-robin" },
    ]);
    const page = await open("accounts");
    await add(page, provider, ["first", "second"]);
    assert.deepEqual(await tokensOf(env, 4), new Set(["token-first", "token-second"]));

    await details(page, "first");
    await textbox(page, "Note").fill("the spare one");
    await page.getByLabel("Priority", { exact: true }).and(page.locator("input")).fill("5");
    await save(page);
    assert.deepEqual(await tokensOf(env, 4), new Set(["token-first"]));

    await textbox(page, "Model prefix").fill("spare");
    await press(page, "Add header");
    await textbox(page, "Name").fill("X-Journey");
    await textbox(page.getByRole("group", { name: "X-Journey" }), "Value").fill("sent");
    await page.getByRole("combobox", { name: "Excluded models" }).fill("kimi-k2.5");
    await page.keyboard.press("Tab");
    await save(page);
    const { ids } = await listed(CLIENT);
    assert.ok(ids.includes(`spare/${SERVED}`), ids.join());
    assert.ok(!ids.includes("spare/kimi-k2.5") && ids.includes("kimi-k2.5"), ids.join());
    assert.equal((await ask(CLIENT, `spare/${SERVED}`)).status, 200);
    assert.equal(provider.received.at(-1).headers["x-journey"], "sent");

    // The provider itself stands as the proxy, which gets the whole address of a request.
    await textbox(page, "Proxy address").fill(provider.url);
    await save(page);
    assert.equal((await ask(CLIENT, `spare/${SERVED}`)).status, 200);
    assert.equal(provider.received.at(-1).isProxied, true);
    await page.reload();
    await textbox(page, "Proxy address").waitFor();
    assert.equal(await textbox(page, "Note").inputValue(), "the spare one");
    assert.equal(await textbox(page, "Proxy address").inputValue(), provider.url);
  },

  async "accounts: a token that cannot be renewed is said"(env) {
    const { open, configure, provider, expects } = env;
    // As the proxy it passes nothing on, so the real provider is not asked.
    await configure([{ op: "set", path: "requests/proxy-url", value: provider.url }]);
    const page = await open("accounts");
    await add(page, provider, ["without"]);
    const held = { ...fileOf(provider, "first"), refresh_token: "made-up" };
    await upload(page, { "first.json": JSON.stringify(held) });
    await rowOf(page, "first").getByRole("link").first().click();
    expects(/^502 POST \/admin\/v0\/credentials\/first\.json\/refresh$/);
    await press(page, "Renew token");
    await shows(page, /^The server could not renew the tokens/);

    await rowOf(page, "without").getByRole("link").first().click();
    await page.getByRole("heading", { level: 3, name: "without@example.invalid" }).waitFor();
    const answered = page.waitForResponse((r) => r.url().endsWith("/without.json/refresh"));
    await press(page, "Renew token");
    // Server fault: a file without a refresh token is answered 200, though nothing was renewed.
    assert.equal((await answered).status(), 200);
  },

  async "accounts: one is switched off and on, and a mixed selection is switched and deleted"(env) {
    const { open, ask, configure, provider, listed } = env;
    await configure([clientKey, relay(provider)]);
    const page = await open("accounts");
    await add(page, provider, ["first", "second"]);
    const toggle = rowOf(page, "first").getByRole("switch");
    await toggle.click();
    await rowOf(page, "first").filter({ hasText: "Disabled" }).waitFor();
    assert.deepEqual(await tokensOf(env, 3), new Set(["token-second"]));
    await toggle.click();
    await rowOf(page, "first").filter({ hasText: "Ready" }).waitFor();

    const group = keyRow(card(page, "OpenAI-compatible"), "relay");
    const all = [rowOf(page, "first"), rowOf(page, "second"), group];
    for (const row of all) await row.getByRole("checkbox").check();
    await shows(page, "2 accounts and 1 key group selected");
    await press(bar(page), "Disable");
    for (const row of all) await row.filter({ hasText: "Disabled" }).waitFor();
    assert.deepEqual((await listed(CLIENT)).ids, []);
    await press(bar(page), "Enable");
    for (const row of all) await row.filter({ hasText: "Ready" }).waitFor();
    for (const model of [SERVED, MODEL]) assert.equal((await ask(CLIENT, model)).status, 200);
    await press(bar(page), "Delete");
    await press(dialog(page), "Delete");
    for (const row of all) await row.waitFor({ state: "detached" });
    assert.deepEqual((await listed(CLIENT)).ids, []);
  },
};
