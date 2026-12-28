// The flows of flows-check.mjs on the key lookup of the sign-in page.
import assert from "node:assert/strict";
import { clientKeyOf } from "../tools/mock/scenario.mjs";
import { KEY, answer, configure, dialog, hold, refusal, shows, until } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";
import { signIn } from "./sign-in.mjs";

// The mock's client keys: one with a limit and an expiry, one limited by cost, and one with neither.
const LIMITED = clientKeyOf("abcd");
const PAID = clientKeyOf("0123");
const UNLIMITED = clientKeyOf("f012");
const PATH = "**/v1/key/usage";

const openLookup = (page) => page.getByRole("button", { name: "Check a key's quota" }).click();
const keyField = (page) => page.getByRole("textbox", { name: /API key/ });
const check = (page) => page.getByRole("button", { name: "Check", exact: true });
const result = (page) => page.getByRole("heading", { name: "Key quota" });
const back = (page) => page.getByRole("button", { name: "Back to sign-in" }).click();
const focused = (locator, what) =>
  until(() => locator.evaluate((e) => e === document.activeElement), what);

async function lookUp(page, key) {
  await keyField(page).fill(key);
  await check(page).click();
}

// All that the page can have kept, the records of every database included.
const kept = async (page) => {
  const inPage = await page.evaluate(async () => {
    const done = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const databases = [];
    for (const { name } of await indexedDB.databases()) {
      const database = await done(indexedDB.open(name));
      for (const store of database.objectStoreNames) {
        const from = database.transaction(store).objectStore(store);
        const records = await Promise.all([done(from.getAllKeys()), done(from.getAll())]);
        databases.push([name, store, records]);
      }
      database.close();
    }
    return [{ ...localStorage }, { ...sessionStorage }, document.cookie, databases];
  });
  return [JSON.stringify(inPage), JSON.stringify(await page.context().cookies()), page.url()];
};

async function keptNowhere(page) {
  for (const place of await kept(page)) assert.ok(!place.includes("client-key"), place);
}

// Passkeys offered, and a prompt that stays up until `accept` or until the page takes it back.
async function holdPasskeyPrompt(page) {
  await answer(page, "/admin", (body) => ({ ...body, passkeys: true }));
  await page.route("**/admin/v0/session/passkey/options", (route) =>
    route.fulfill({ json: { ceremony_id: "held", public_key: { challenge: "AAAA" } } }),
  );
  await page.addInitScript(() => {
    navigator.credentials.get = ({ signal }) =>
      new Promise((resolve, reject) => {
        window.prompted = "up";
        window.accept = () => resolve({ toJSON: () => ({ id: "held" }) });
        signal.addEventListener("abort", () => {
          window.prompted = "taken back";
          reject(signal.reason);
        });
      });
  });
}

export const lookupFlows = {
  async "a key is looked up, with the accounts' quota once Settings shows it"({ open, visit }) {
    const settings = await open("overview?open=settings&section=access");
    const name = "Show account quota in key lookups";
    await dialog(settings).getByRole("switch", { name }).check();
    await settings.getByRole("button", { name: "Save changes" }).click();
    await dialog(settings).getByRole("button", { name: "Save 1 change" }).click();
    await shows(settings, "Settings saved.");

    const page = await visit("");
    await openLookup(page);
    await focused(keyField(page), "the key field focused");
    await keyField(page).fill(LIMITED);
    await keyField(page).press("Enter");
    await focused(result(page), "the result's heading focused");
    await page
      .locator("[aria-live], [role=status]")
      .filter({ hasText: "Usable · 3.8M of 5M tokens left" })
      .first()
      .waitFor({ state: "attached" });
    const texts = ["Tokens left", "in 12 days", "Account quota left", "Claude", "Codex"];
    for (const text of [...texts, "5-hour limit", "Weekly limit", "Updated"])
      await shows(page, text);
    await page.getByRole("button", { name: "Check another key" }).click();
    await focused(keyField(page), "the empty field focused");
    assert.equal(await keyField(page).inputValue(), "");
  },

  async "a key limited by cost shows the amounts and when it starts anew"({ visit }) {
    const page = await visit("");
    await openLookup(page);
    await lookUp(page, PAID);
    await result(page).waitFor();
    for (const text of ["Amount left", "$3.20 used, $6.80 of $10 left", "68%", "Resets"])
      await shows(page, text);
    assert.equal(await page.getByText("Tokens left").count(), 0);
  },

  async "a key without a limit says so, and the accounts stay out by default"({ visit }) {
    const page = await visit("");
    await openLookup(page);
    await lookUp(page, UNLIMITED);
    await result(page).waitFor();
    await shows(page, "This key has no limit.");
    await shows(page, "Never");
    assert.equal(await page.getByText("Tokens left").count(), 0);
    assert.equal(await page.getByText("Resets", { exact: true }).count(), 0);
    assert.equal(await page.getByText("Account quota left").count(), 0);
  },

  async "each failed lookup is said at the field, and one press sends one request"({ visit }) {
    const page = await visit("");
    await openLookup(page);
    await lookUp(page, "sk-wrong");
    await shows(page, "Wrong key.");
    await focused(keyField(page), "the field focused again");

    const held = (route) =>
      route.fulfill({ ...refusal(429, "", "held"), headers: { "Retry-After": "30" } });
    await page.route(PATH, held);
    await check(page).click();
    await shows(page, "Too many tries. Try again in 30s.");
    await page.unroute(PATH, held);
    await page.route(PATH, (route) => route.abort());
    await check(page).click();
    await shows(page, "The server did not answer.");
    await page.unroute(PATH);

    let sent = 0;
    let release;
    const released = new Promise((resolve) => (release = resolve));
    await page.route(PATH, async (route) => {
      sent++;
      await released;
      await route.fallback();
    });
    await keyField(page).fill(LIMITED);
    // Enter that only confirms an input method's conversion.
    await keyField(page).evaluate((input) =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }),
      ),
    );
    assert.equal(await check(page).getAttribute("aria-busy"), null);
    await keyField(page).press("Enter");
    await keyField(page).press("Enter");
    await until(() => sent > 0, "the request");
    assert.equal(await check(page).getAttribute("aria-busy"), "true");
    assert.equal(await keyField(page).isEditable(), false);
    assert.equal(await keyField(page).inputValue(), LIMITED);
    release();
    await result(page).waitFor();
    assert.equal(sent, 1);
  },

  async "opening the lookup ends a sign-in under way, and waits for a key's check"({ visit }) {
    const page = await visit("", { prepare: holdPasskeyPrompt });
    const prompted = () => page.evaluate(() => window.prompted);
    await page.getByRole("button", { name: "Sign in with a passkey" }).click();
    await until(async () => (await prompted()) === "up", "the passkey prompt");
    await openLookup(page);
    assert.equal(await prompted(), "taken back");
    await back(page);

    const release = await hold(page, "/admin/v0/session");
    await signIn(page, KEY);
    const lookup = page.getByRole("button", { name: "Check a key's quota" });
    assert.equal(await lookup.isDisabled(), true);
    release();
    await pageTitle(page).waitFor();
  },

  async "the lookup cannot be opened while a passkey is being finished"({ visit }) {
    const page = await visit("", { prepare: holdPasskeyPrompt });
    const lookup = page.getByRole("button", { name: "Check a key's quota" });
    const release = await hold(page, "/admin/v0/session/passkey/finish");
    await page.getByRole("button", { name: "Sign in with a passkey" }).click();
    await until(() => page.evaluate(() => window.prompted === "up"), "the passkey prompt");
    assert.equal(await lookup.isDisabled(), false);
    await page.evaluate(() => window.accept());
    await until(() => lookup.isDisabled(), "the lookup button to be off");
    // The mock knows no such passkey, so the sign-in fails and the lookup is offered again.
    release();
    await until(() => lookup.isEnabled(), "the lookup button to be on again");
    await openLookup(page);
    await keyField(page).waitFor();
  },

  async "a server without client keys says that there are none"({ visit }) {
    const page = await visit("");
    await openLookup(page);
    await lookUp(page, LIMITED);
    await shows(page, "This server has no API keys.");
  },

  async "the key is kept nowhere, and signing in works after the lookup"({ visit, base }) {
    const page = await visit("overview", {
      prepare: (page) =>
        page.context().addCookies([{ name: "other", value: "1", url: `${base}/` }]),
    });
    await openLookup(page);
    // Typed and never sent, the key is gone once the view is left.
    await keyField(page).fill(LIMITED);
    await back(page);
    await openLookup(page);
    assert.equal(await keyField(page).inputValue(), "");
    // The request's cache mode shows only where it is made.
    await page.evaluate(() => {
      const send = window.fetch;
      window.fetch = (url, init) => {
        if (String(url).endsWith("/v1/key/usage")) window.cacheMode = init?.cache;
        return send(url, init);
      };
    });
    let release;
    const released = new Promise((resolve) => (release = resolve));
    await page.route(PATH, async (route) => {
      await released;
      await route.fallback();
    });
    const [request] = await Promise.all([page.waitForRequest(PATH), lookUp(page, LIMITED)]);
    const headers = await request.allHeaders();
    assert.equal(headers.authorization, `Bearer ${LIMITED}`);
    assert.equal(headers.cookie, undefined);
    assert.equal(headers["x-ck-dashboard"], undefined);
    assert.equal(await page.evaluate(() => window.cacheMode), "no-store");
    await keptNowhere(page);
    release();
    await result(page).waitFor();
    await keptNowhere(page);
    await back(page);
    const management = page.getByRole("textbox", { name: /Management key/ });
    await focused(management, "the management key field focused");
    await openLookup(page);
    assert.equal(await keyField(page).inputValue(), "");
    await back(page);
    await signIn(page, KEY);
    await pageTitle(page, "Overview").waitFor();
  },

  async "phone: the lookup and its answer fit 393 px"({ open, visit }) {
    const settings = await open("overview");
    await configure(settings, [{ op: "set", path: "access/show-account-quota", value: true }]);
    const page = await visit("", { phone: true });
    await page.setViewportSize({ width: 393, height: 852 });
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    await openLookup(page);
    assert.ok((await width()) <= 393, `the form is ${await width()} px wide`);
    await lookUp(page, LIMITED);
    await shows(page, "Account quota left");
    assert.ok((await width()) <= 393, `the answer is ${await width()} px wide`);
  },
};

lookupFlows["a server without client keys says that there are none"].mock = [
  "--accounts",
  "0",
  "--keyless",
];
