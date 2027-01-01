// The journeys through Settings: a value of each kind acts on requests, and the configuration is
// taken away as a file and brought back.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dialog, shows } from "../flows-kit.mjs";
import { pageTitle } from "../page-title.mjs";
import { signIn } from "../sign-in.mjs";
import { choose, CLIENT, clientKey, go, keyOf, MODEL, press, relay, saveSettings } from "./kit.mjs";

const keys = [{ "api-key": "provider-key-1" }, { "api-key": "provider-key-2" }];
const section = (name) => `overview?open=settings&section=${name}`;
/** The field alone: a group around it may have the same name. */
const field = (page, name) =>
  dialog(page).getByLabel(name, { exact: true }).and(page.locator("input"));

/** Opens a section as a new visit would, which reads what the server holds. */
async function show(page, name) {
  await go(page, section(name));
  await page.reload();
  await dialog(page).getByRole("heading", { level: 2 }).first().waitFor();
}

async function type(page, name, text) {
  await field(page, name).fill(text);
  await field(page, name).press("Tab");
}

/** How many of the provider's keys four requests used. */
async function keysUsed({ ask, provider }) {
  const before = provider.received.length;
  for (let i = 0; i < 4; i++) assert.equal((await ask(CLIENT, MODEL)).status, 200);
  return new Set(provider.received.slice(before).map(keyOf)).size;
}

export const settingsJourneys = {
  async "settings: a switch and a choice decide which key a request takes"(env) {
    const { open, configure, provider } = env;
    await configure([clientKey, relay(provider, { keys })]);
    const page = await open(section("routing"));
    await choose(page, "Routing strategy", "Round robin");
    await saveSettings(page);
    // One conversation stays on one key until the switch lets it go.
    assert.equal(await keysUsed(env), 1);
    await dialog(page).getByRole("switch", { name: "Session affinity" }).uncheck();
    await saveSettings(page);
    assert.equal(await keysUsed(env), 2);

    await show(page, "routing");
    const strategy = dialog(page).getByRole("combobox", { name: "Routing strategy" });
    await strategy.filter({ hasText: "Round robin" }).waitFor();
    assert.equal(await dialog(page).getByRole("switch", { name: "Session affinity" }).isChecked(), false);
    await choose(page, "Routing strategy", "Fill first");
    await saveSettings(page);
    assert.equal(await keysUsed(env), 1);
    await dialog(page).getByRole("switch", { name: "Session affinity" }).check();
    const quota = dialog(page).getByRole("switch", { name: "Read account quota automatically" });
    assert.equal(await quota.isChecked(), true);
    await quota.uncheck();
    await choose(page, "Routing strategy", "Random");
    await saveSettings(page);
    await show(page, "routing");
    await strategy.filter({ hasText: "Random" }).waitFor();
    assert.equal(await dialog(page).getByRole("switch", { name: "Session affinity" }).isChecked(), true);
    assert.equal(await quota.isChecked(), false);
  },

  async "settings: a number, a duration and a text are refused, saved, used and put back"(env) {
    const { open, ask, configure, provider, manage } = env;
    await configure([clientKey, relay(provider)]);
    const page = await open(section("requests"));
    const large = { text: "Hello ".repeat(1_000) };
    await type(page, "Largest request body", "4000");
    await saveSettings(page);
    assert.equal((await ask(CLIENT, MODEL, large)).status, 413);
    assert.equal((await ask(CLIENT, MODEL)).status, 200);
    await show(page, "requests");
    assert.equal(await field(page, "Largest request body").inputValue(), "4000");
    await type(page, "Largest request body", "0");
    await saveSettings(page);
    assert.equal((await ask(CLIENT, MODEL, large)).status, 200);

    const proxy = field(page, "Proxy address");
    await type(page, "Proxy address", "ftp://127.0.0.1");
    await press(page, "Save changes");
    await shows(page, "Enter direct, none, or an http");
    assert.equal(await proxy.getAttribute("aria-invalid"), "true");
    await type(page, "Proxy address", provider.url);
    await saveSettings(page);
    await ask(CLIENT, MODEL);
    assert.equal(provider.received.at(-1).isProxied, true);
    await show(page, "requests");
    assert.equal(await proxy.inputValue(), provider.url);
    await type(page, "Proxy address", "");
    await saveSettings(page);
    await ask(CLIENT, MODEL);
    assert.equal(provider.received.at(-1).isProxied, false);

    for (const hours of ["3", "1"]) {
      await show(page, "routing");
      await type(page, "Affinity duration", hours);
      await saveSettings(page);
      const { body } = await manage("GET", "/admin/v0/config/effective");
      assert.equal((body.config ?? body).routing["session-affinity-ttl"], `${hours}h`);
      await show(page, "routing");
      assert.equal(await field(page, "Affinity duration").inputValue(), hours);
    }
  },

  async "settings: a value that only the server refuses is said in its editor"(env) {
    const { open, expects, manage } = env;
    const stored = async () => (await manage("GET", "/admin/v0/config/effective")).headers.get("etag");
    const page = await open(section("advanced"));
    const before = await stored();
    await press(dialog(page), "Edit Upstream deadlines");
    const editor = dialog(page).getByRole("textbox", { name: "JSON text" });
    await editor.fill('{ "idle-seconds": -1 }');
    await press(dialog(page), "Review changes");
    expects(/^422 POST \/admin\/v0\/config\/apply$/);
    await press(dialog(page), "Save");
    // The editor of the value stays open, with the refusal in it.
    await shows(dialog(page), "The server does not accept this value (the configuration is invalid)");
    await dialog(page).getByText("requests/upstream-timeouts", { exact: true }).waitFor();
    assert.equal(await stored(), before);
  },

  async "settings: a value edited as JSON is reviewed and saved by Ctrl+S"({ open, manage }) {
    const page = await open(section("advanced"));
    await press(dialog(page), "Edit Upstream deadlines");
    const editor = dialog(page).getByRole("textbox", { name: "JSON text" });
    await editor.fill('{ "total-seconds": 900 }');
    await page.keyboard.press("ControlOrMeta+s");
    // The first press only shows the change, and the second saves what is shown.
    await dialog(page).getByRole("button", { name: "Save", exact: true }).waitFor();
    await dialog(page)
      .getByText(/"total-seconds": 900/)
      .waitFor();
    const stored = async () => {
      const { body } = await manage("GET", "/admin/v0/config/effective");
      return body.requests?.["upstream-timeouts"]?.["total-seconds"];
    };
    assert.equal(await stored(), undefined);
    await page.keyboard.press("ControlOrMeta+s");
    await shows(page, "Saved.");
    await editor.waitFor({ state: "detached" });
    assert.equal(await stored(), 900);
  },

  async "settings: an exported configuration brings back what was changed since"(env) {
    const { open, ask, configure, provider, listed } = env;
    await configure([clientKey, relay(provider)]);
    const page = await open(section("advanced"));
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      press(dialog(page), "Export"),
    ]);
    const text = await readFile(await download.path(), "utf8");
    for (const secret of [CLIENT, "provider-key-1"]) assert.ok(!text.includes(secret));

    await configure([relay(provider, { models: [{ name: "real-model-2" }] })]);
    assert.deepEqual((await listed(CLIENT)).ids, ["real-model-2"]);
    await page.reload();
    await press(dialog(page), "Import");
    await dialog(page)
      .locator('input[type="file"]')
      .setInputFiles({ name: "config.json", mimeType: "application/json", buffer: Buffer.from(text) });
    await dialog(page).getByText("Resources changed").waitFor();
    await press(dialog(page), "Import");
    await shows(page, "Configuration imported.");
    // The secrets that the file leaves out are still the server's.
    assert.deepEqual((await listed(CLIENT)).ids, [MODEL]);
    assert.equal((await ask(CLIENT, MODEL)).status, 200);
  },

  async "settings: a new management key ends every session, and alone signs in"(env) {
    const { open, expects, manage } = env;
    const other = await open("accounts");
    const page = await open(section("access"));
    await press(dialog(page), "Set new key");
    await dialog(page).getByRole("textbox", { name: /^New key/ }).fill("another-management-key");
    await dialog(page).getByRole("textbox", { name: /^Repeat the new key/ }).fill("another-management-key");
    await press(dialog(page), "Save");
    await shows(page, "Management key changed. Sign in with the new key.");
    expects(/^401 /);
    assert.equal((await manage("GET", "/admin/v0/credentials")).status, 401);
    await other.reload();
    await signIn(other, env.key);
    await shows(other, "Wrong key.");
    await signIn(other, "another-management-key");
    await pageTitle(other, "Accounts").waitFor();
  },
};
