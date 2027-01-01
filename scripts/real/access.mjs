// The journeys through who may ask the server: passkeys, the key lookup of the sign-in page, and
// other web sites. Chrome finds every name under .localhost on this computer.
import assert from "node:assert/strict";
import { dialog, shows } from "../flows-kit.mjs";
import { addAuthenticator } from "../flows-passkeys.mjs";
import { pageTitle } from "../page-title.mjs";
import { signIn } from "../sign-in.mjs";
import { CLIENT, MODEL, press, relay, saveSettings } from "./kit.mjs";

const ACCESS = "overview?open=settings&section=access";
const CONFIG = "/admin/v0/config/effective";

const typeKey = (page, key) =>
  dialog(page).getByRole("textbox", { name: /Management key/ }).fill(key);

/** What a page of another site gets for a request with the management key, or with a wrong one. */
const askFrom = (page, url, key, method = "GET") =>
  page.evaluate(
    async ([to, secret, how]) => {
      const headers = { Authorization: `Bearer ${secret}` };
      const response = await fetch(to, { method: how, headers });
      return { status: response.status, text: await response.text() };
    },
    [url, key, method],
  );

/** Twenty requests are refused, and none of them counts as a guess at the key. */
async function refused({ manage, key }, page, url) {
  for (let i = 0; i < 20; i++) {
    const { status, text } = await askFrom(page, url, i % 2 ? key : "wrong");
    assert.equal(status, 403, text);
    assert.match(text, /management\.allowed-hosts/);
  }
  assert.equal((await manage("GET", CONFIG)).status, 200);
}

/**
 * What an image or a script tag of another site can send: no preflight, no key, and an answer that
 * its page cannot read. Refused, and none of them counts as a guess at the key.
 */
async function refusedBare({ manage }, page, url) {
  for (let i = 0; i < 20; i++) {
    const answered = page.waitForResponse(url);
    await page.evaluate((to) => fetch(to, { mode: "no-cors" }), url);
    assert.equal((await answered).status(), 403);
  }
  assert.equal((await manage("GET", CONFIG)).status, 200);
}

export const accessJourneys = {
  async "access: a passkey is added, signs in, and is deleted"({ base, visit, expects, key }) {
    const page = await visit("");
    await addAuthenticator(page);
    await page.goto(`${base.replace("127.0.0.1", "localhost")}/#${ACCESS}`);
    await signIn(page, key);
    await press(dialog(page), "Use this address");
    await saveSettings(page);
    await press(dialog(page), "Add a passkey");
    await dialog(page).getByRole("textbox", { name: "Name", exact: true }).fill("Laptop");
    await typeKey(page, key);
    await press(dialog(page), "Add");
    await shows(page, "Passkey Laptop added.");
    await press(dialog(page), "Close");
    await press(page, "Sign out");
    await press(page, "Sign in with a passkey");
    await page.getByRole("button", { name: "Settings" }).waitFor();

    await page.evaluate((hash) => (location.hash = hash), `#${ACCESS}`);
    await press(dialog(page), "Delete Laptop");
    await typeKey(page, key);
    await press(dialog(page), "Delete");
    await shows(page, /Passkey deleted, so every browser was signed out/);
    // The browser still holds the passkey, and the server takes it no more.
    expects(/^4\d\d POST \/admin\/v0\/session\/passkey\//);
    const refusal = page.waitForResponse((response) => response.status() >= 400);
    await press(page, "Sign in with a passkey");
    await refusal;
    assert.equal(await page.getByRole("button", { name: "Settings" }).count(), 0);
  },

  async "access: a client key's limit is looked up at the sign-in page"(env) {
    const { open, visit, ask, configure, provider, expects, addAccount } = env;
    const spec = { key: CLIENT, limit: { tokens: 5_000, reset: "never" } };
    await configure([{ op: "put", kind: "client-key", id: "tool", spec }, relay(provider)]);
    await addAccount("first");
    assert.equal((await ask(CLIENT, MODEL)).status, 200);
    const page = await visit("");
    await press(page, "Check a key's quota");
    const look = async (key) => {
      await page.getByRole("textbox", { name: /API key/ }).fill(key);
      const answered = page.waitForResponse((response) => response.url().endsWith("/v1/key/usage"));
      await press(page, "Check");
      return answered;
    };
    expects(/^401 GET \/v1\/key\/usage$/);
    await look("sk-wrong");
    await shows(page, "Wrong key.");
    /** Whether the answer about the key also holds the accounts behind it. */
    const hasAccounts = async () => {
      const answer = await look(CLIENT);
      await page.getByRole("heading", { name: "Key quota" }).waitFor();
      await shows(page, "Usable");
      await shows(page, "3.5K of 5K tokens left");
      return "accounts" in (await answer.json());
    };
    assert.equal(await hasAccounts(), false);

    const settings = await open(ACCESS);
    const shown = dialog(settings).getByRole("switch", { name: "Show account quota in key lookups" });
    for (const isOn of [true, false]) {
      await shown.setChecked(isOn);
      await saveSettings(settings);
      await press(page, "Check another key");
      assert.equal(await hasAccounts(), isOn);
    }
  },

  async "access: another web site is refused until Settings allows its name"(env) {
    const { base, origin, provider, visit, open, expects, manage, key } = env;
    const named = (url, host) => url.replace("127.0.0.1", host);
    const at = async (url) => {
      const page = await visit("");
      await page.goto(url);
      return page;
    };
    expects(/^403 /);
    expects(/^404 GET \/$/);
    const evil = await at(named(provider.url, "evil.localhost"));
    await refused(env, evil, origin + CONFIG);
    await refusedBare(env, evil, origin + CONFIG);
    await refused(env, await at(provider.url), origin + CONFIG);
    // The server under a name of its visitor's choosing, as when a name is pointed at this address.
    const renamed = named(origin, "panel.localhost");
    await refused(env, await at(`${named(base, "panel.localhost")}/`), renamed + CONFIG);

    // A provider sends the browser back from its own site, and that request alone passes.
    const login = await manage("POST", "/admin/v0/sign-ins", { provider: "codex" });
    const state = new URL(login.body.url).searchParams.get("state");
    const back = `${origin}/admin/v0/sign-ins/callback?error=access_denied&state=${state}`;
    const answered = evil.waitForResponse(back);
    await evil.evaluate((url) => location.assign(url), back);
    assert.equal((await answered).status(), 200);

    const panel = await visit("", { host: "panel.localhost" });
    await signIn(panel, key);
    await shows(panel, "management.allowed-hosts");
    const page = await open(ACCESS);
    const names = dialog(page).getByLabel("Allowed host names", { exact: true });
    await names.fill("panel.localhost, tools.localhost");
    await names.press("Tab");
    await saveSettings(page);
    await signIn(panel, key);
    await pageTitle(panel, "Overview").waitFor();
    const tools = await at(named(provider.url, "tools.localhost"));
    assert.equal((await askFrom(tools, origin + CONFIG, key)).status, 200);
    // A delete that names no revision gets as far as the API's own refusal.
    expects(/^428 DELETE /);
    const setting = `${origin}/admin/v0/config/resources/setting/no-such-setting`;
    assert.equal((await askFrom(tools, setting, key, "DELETE")).status, 428);
    await refused(env, await at(named(provider.url, "evil.localhost")), origin + CONFIG);

    await page.reload();
    await names.fill("");
    await names.press("Tab");
    await saveSettings(page);
    await refused(env, tools, origin + CONFIG);
  },
};
