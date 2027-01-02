// The flows of flows-check.mjs through the "Add an account" wizard. The mock ends only Copilot's
// sign-in and leaves the others waiting, so how one of those ends is written into its status at the
// network.
import assert from "node:assert/strict";
import { details } from "./flows-credits.mjs";
import {
  accounts,
  contrast,
  dialog,
  drawn,
  many,
  refusal,
  rows,
  shows,
  until,
  withoutClipboard,
  writes,
} from "./flows-kit.mjs";

/** Answers the status reads of the sign-in with `end` once it is set. */
async function ending(page) {
  const state = { end: null };
  await page.route("**/admin/v0/sign-ins/*", async (route) => {
    if (route.request().method() !== "GET" || !state.end) return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ...state.end } });
  });
  return state;
}

/** A Claude account that appears in the list once the sign-in has succeeded. */
const arrives = (page, state) =>
  accounts(page, (list) => {
    if (state.end?.status !== "completed") return list;
    const claude = list.find((a) => a.provider === "claude");
    return [...list, ...many([claude], 1, () => ({ email: "new@example.invalid" }))];
  });

const started = (sent) => sent.filter((w) => w.line === "POST /admin/v0/sign-ins");
const cancelled = (sent) => sent.filter((w) => w.line.startsWith("DELETE /admin/v0/sign-ins/"));

/** The accounts with Claude's first one signed out. */
const signedOut = (list) => {
  const first = list.find((a) => a.provider === "claude" && !a.disabled);
  const status_message = "unauthorized (refresh token invalid)";
  return list.map((a) =>
    a === first ? { ...a, status: "error", status_message, unavailable: true } : a,
  );
};

/** Lets the test hide the tab, as the browser does when another one is in front. */
function hideable() {
  let isHidden = false;
  Object.defineProperty(document, "hidden", { get: () => isHidden });
  Object.defineProperty(document, "visibilityState", {
    get: () => (isHidden ? "hidden" : "visible"),
  });
  window.setHidden = (value) => {
    isHidden = value;
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  };
}

async function signInFrom(page) {
  await page.getByRole("button", { name: "Add account" }).click();
  await dialog(page).getByRole("button", { name: "Continue" }).click();
}

export const connectFlows = {
  async "a browser sign-in adds the account"({ open }) {
    let state;
    const page = await open("accounts", {
      prepare: async (p) => {
        state = await ending(p);
        await arrives(p, state);
      },
    });
    const sent = writes(page);
    await signInFrom(page);
    const link = dialog(page).getByRole("link", { name: "Open sign-in page" });
    await link.and(page.locator('[href^="https://auth.example.invalid/authorize"]')).waitFor();
    assert.equal(JSON.parse(started(sent)[0].body).provider, "claude");
    await shows(page, "Page won’t open after signing in?");
    state.end = { status: "completed" };
    await dialog(page).getByText("Claude account added").waitFor();
    await dialog(page).getByText("new@example.invalid").waitFor();
    await dialog(page).getByRole("button", { name: "Done" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.equal(started(sent).length, 1);
    assert.deepEqual(cancelled(sent), []);
  },

  async "from another computer both steps are open, and link and address pass whole"({ open }) {
    const page = await open("accounts", { host: "remote.localhost", prepare: withoutClipboard });
    const sent = writes(page);
    const made = page.waitForResponse(
      (r) => r.url().endsWith("/admin/v0/sign-ins") && r.request().method() === "POST",
    );
    await signInFrom(page);
    const { url } = await (await made).json();
    const steps =dialog(page).getByRole("list", { name: "Steps of the sign-in" });
    const step = (name) => steps.getByRole("listitem").filter({ hasText: name });
    const first = step("Sign in and approve");
    const link = first.getByRole("link", { name: "Open sign-in page" });
    await link.waitFor();
    assert.equal(await link.getAttribute("href"), url);
    const { redirect_uri: back, state } = Object.fromEntries(new URL(url).searchParams);
    assert.equal(back, "http://localhost:1455/auth/callback");
    await first.getByRole("button", { name: "Copy link" }).click();
    const clipboard = () => page.evaluate(() => window.realClipboard.readText());
    await until(async () => (await clipboard()) === url, "the whole link in the clipboard");
    assert.equal(await page.getByText("Page won’t open after signing in?").count(), 0);

    // A password field would have no such role.
    const field = step("Paste the address").getByRole("textbox");
    const finish = step("Paste the address").getByRole("button", { name: "Finish sign-in" });
    const pasted = () => sent.filter((w) => w.line.endsWith("/callback"));
    await field.fill("localhost:1455/auth/callback?code=flow");
    await finish.click();
    await shows(page, /^Paste the full address from the browser/);
    assert.deepEqual(pasted(), []);
    // The address of another sign-in is refused, and the right one can follow it.
    const other = `${back}?code=flow&state=other`;
    const refused = page.waitForResponse((r) => r.url().endsWith("/callback"));
    await field.fill(other);
    await finish.click();
    assert.equal((await refused).status(), 404);
    await until(() => finish.isEnabled(), "the button after the refusal");
    const address = `${back}?code=flow&state=${state}`;
    await field.fill(address);
    await finish.click();
    await shows(page, "Address sent. Finishing the sign-in…");
    assert.deepEqual(
      pasted().map((w) => JSON.parse(w.body).redirect_url),
      [other, address],
    );
    // A sign-in takes one address.
    await until(() => field.isDisabled(), "the field off");
    await until(() => finish.isDisabled(), "the button off");
  },

  async "a device code is shown until the sign-in is approved"({ open }) {
    let state;
    const page = await open("accounts", {
      prepare: async (p) => {
        state = await ending(p);
        await arrives(p, state);
        await p.route("**/admin/v0/sign-ins", async (route) => {
          const response = await route.fetch();
          const device = { flow: "device", user_code: "ABCD-EFGH", expires_in: 900 };
          await route.fulfill({ response, json: { ...(await response.json()), ...device } });
        });
      },
    });
    await signInFrom(page);
    await dialog(page).getByRole("heading", { name: "ABCD-EFGH" }).waitFor();
    await dialog(page).getByRole("button", { name: "Copy code" }).waitFor();
    await dialog(page)
      .getByText(/expires in/)
      .waitFor();
    assert.equal(await page.getByText("Page won’t open after signing in?").count(), 0);
    state.end = { status: "completed" };
    await dialog(page).getByText("Claude account added").waitFor();
  },

  async "a Copilot sign-in shows GitHub's page and the code, and restores the account"({ open }) {
    const page = await open("accounts");
    const sent = writes(page);
    await page.getByRole("button", { name: "Add account" }).click();
    await dialog(page).getByText("Copilot", { exact: true }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await dialog(page).getByRole("heading", { name: "Approve on GitHub’s website" }).waitFor();
    await dialog(page).getByText("The GitHub account needs a Copilot plan.").waitFor();
    await dialog(page).getByRole("heading", { name: "MOCK-CODE" }).waitFor();
    const link = dialog(page).getByRole("link", { name: "Open sign-in page" });
    assert.equal(await link.getAttribute("href"), "https://auth.example.invalid/device");
    assert.equal(await page.getByText("Page won’t open after signing in?").count(), 0);
    assert.equal(JSON.parse(started(sent)[0].body).provider, "copilot");
    // The mock approves after five seconds, and the page asks every two.
    const renewed = dialog(page).getByText("Signed in to the Copilot account again");
    await renewed.waitFor({ timeout: 15_000 });
    await dialog(page).getByText("octo-workshop").waitFor();
    await dialog(page).getByRole("button", { name: "Done" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    await page.getByRole("textbox", { name: "Search accounts" }).fill("GitHub Copilot");
    await until(async () => (await rows(page).count()) === 2, "the two Copilot accounts");
    const restored = rows(page).filter({ hasText: "octo-workshop" });
    await restored.filter({ hasText: "Ready" }).waitFor();
  },

  async "a Codex key and a Claude group without an address show and use the provider's own"({
    open,
  }) {
    const page = await open("accounts");
    await page.getByRole("button", { name: "Add account" }).click();
    await dialog(page).getByText("API key", { exact: true }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await dialog(page).getByRole("combobox", { name: "Provider" }).click();
    await page.getByRole("option", { name: "Codex", exact: true }).click();
    const sent = writes(page);
    const field = (name) => dialog(page).getByRole("textbox", { name, exact: true });
    await field("API key").fill("sk-flow-0123456789");
    const add = dialog(page).getByRole("button", { name: "Add", exact: true });
    const own = "https://api.openai.com/v1";
    assert.equal(await field("URL").getAttribute("placeholder"), own);
    assert.equal(await field("URL").inputValue(), "");
    const probe = page.waitForRequest(/\/probes$/);
    await dialog(page).getByRole("button", { name: "Test", exact: true }).click();
    assert.equal((await probe).postDataJSON().url, `${own}/models`);
    sent.length = 0;
    await add.click();
    await dialog(page).getByText("API key added").waitFor();
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
    assert.match(sent[0].body, /"base-url":"https:\/\/api\.openai\.com\/v1"/);

    await dialog(page).getByRole("button", { name: "Done" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    await page.evaluate(() => (location.hash = "#accounts?provider=claude&type=key"));
    await page.getByRole("link", { name: "team", exact: true }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const url = dialog(page).getByRole("textbox", { name: /^Base URL/ });
    assert.equal(await url.getAttribute("placeholder"), "https://api.anthropic.com");
    assert.equal(await url.inputValue(), "");
  },

  async "a key at an address without a model list is added and kept with the models named"({
    open,
  }) {
    const page = await open("accounts?type=key&connect=openai-compatibility&open=connect");
    await dialog(page).getByRole("combobox", { name: "Provider" }).click();
    await page.getByRole("option", { name: "Claude", exact: true }).click();
    // One address has no list; every other one lists a model.
    let missing = "https://api.anthropic.com";
    await page.route("**/admin/v0/probes", (route) => {
      const isMissing = route.request().postDataJSON().url === `${missing}/v1/models?limit=1000`;
      const body = isMissing ? "Not Found" : JSON.stringify({ data: [{ id: "flow-pro" }] });
      return route.fulfill({ json: { status_code: isMissing ? 404 : 200, header: {}, body } });
    });
    const url = dialog(page).getByRole("textbox", { name: /^URL/ });
    const models = dialog(page).getByRole("combobox", { name: /^Models/ });
    const press = (name) => dialog(page).getByRole("button", { name, exact: true }).click();
    const unlisted = "This address has no model list. Enter the models it serves.";
    await dialog(page).getByRole("textbox", { name: "API key", exact: true }).fill("sk-flow-1");
    assert.equal(await url.getAttribute("placeholder"), "https://api.anthropic.com");
    assert.equal(await models.count(), 0);
    await press("Test");
    await shows(page, "Refused (HTTP 404): Not Found");

    const address = "https://flow.example.invalid/anthropic";
    missing = address;
    await url.fill(address);
    await models.fill("dropped");
    await page.keyboard.press("Tab");
    await url.fill("https://api.anthropic.com/");
    await models.waitFor({ state: "detached" });
    await url.fill(address);
    await press("Remove dropped");
    // The focus goes to the field, whose open list covers the button.
    await page.keyboard.press("Tab");
    await press("Test");
    await shows(page, unlisted);
    const sent = writes(page);
    await url.fill(`${address}/`);
    await press("Add");
    await drawn(dialog(page).getByText("Enter at least one model.")).waitFor();
    assert.deepEqual(sent, []);
    // One model is taken from the list of an address that has one, the other is typed.
    await url.fill("https://listed.example.invalid/anthropic");
    await press("Test");
    await press("Use these models");
    await url.fill(address);
    await models.fill("flow-lite");
    await page.keyboard.press("Tab");
    sent.length = 0;
    await press("Add");
    await dialog(page).getByText("API key added").waitFor();
    assert.match(sent[0].body, /"base-url":"https:\/\/flow\.example\.invalid\/anthropic"/);
    assert.match(sent[0].body, /"models":\[\{"name":"flow-pro"\},\{"name":"flow-lite"\}\]/);
    await press("Done");
    await page.locator("dialog[open]").waitFor({ state: "detached" });

    const added = rows(page).filter({ hasText: "Group 2" });
    await added.getByRole("button", { name: /^Edit: / }).click();
    for (const model of ["flow-pro", "flow-lite"]) await press(`Remove ${model}`);
    await page.keyboard.press("Tab");
    await dialog(page).getByRole("button", { name: /^Test: Key 1 / }).click();
    await shows(page, unlisted);
    await dialog(page).getByRole("textbox", { name: /^Base URL/ }).fill(`${address}/`);
    sent.length = 0;
    await press("Save");
    await drawn(dialog(page).getByText("Enter at least one model.")).waitFor();
    assert.deepEqual(sent, []);
  },

  async "a refused sign-in says why and can be started again"({ open }) {
    let state;
    const page = await open("accounts", { prepare: async (p) => (state = await ending(p)) });
    const sent = writes(page);
    state.end = { status: "failed", error: "access_denied by the owner of the account" };
    await signInFrom(page);
    await dialog(page).getByText("Claude sign-in failed").waitFor();
    await dialog(page)
      .getByText(/access_denied/)
      .waitFor();
    state.end = null;
    await dialog(page).getByRole("button", { name: "Retry" }).click();
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    await dialog(page)
      .getByText(/Waiting for approval|This updates by itself/)
      .waitFor();
    assert.equal(started(sent).length, 2);
  },

  async "a sign-in that could not be cancelled is said, and can be cancelled again"({ open }) {
    const page = await open("accounts");
    const sent = writes(page);
    const failing = (route) =>
      route.request().method() === "DELETE"
        ? route.fulfill(refusal(500, "internal", "The server could not cancel it."))
        : route.fallback();
    await page.route("**/admin/v0/sign-ins/*", failing);
    await signInFrom(page);
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    const toast = page.getByText(/It may still complete and add an account\./).first();
    await toast.waitFor();
    const again = page.getByRole("button", { name: "Cancel again" });
    // Past the time a passing notice would have left.
    await page.waitForTimeout(6_000);
    assert.ok(await toast.isVisible(), "the notice has left");
    for (const scheme of ["light", "dark"]) {
      if (scheme === "dark")
        await page.getByRole("button", { name: "Switch to dark mode" }).click();
      // The colors fade from one mode to the other.
      await page.waitForTimeout(500);
      const ratio = await contrast(again);
      assert.ok(ratio >= 4.5, `"Cancel again" is ${ratio.toFixed(2)}:1 in ${scheme} mode`);
    }
    await page.unroute("**/admin/v0/sign-ins/*", failing);
    await again.click();
    await shows(page, "Claude sign-in cancelled");
    const lines = cancelled(sent).map((w) => w.line);
    assert.equal(lines.length, 2, lines.join(", "));
    assert.equal(lines[0], lines[1]);
  },

  async "a row's button starts one sign-in, and a reload of its address starts none"({ open }) {
    const page = await open("accounts", { prepare: (p) => accounts(p, signedOut) });
    const sent = writes(page);
    await page.getByRole("button", { name: "Sign in again" }).first().click();
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    assert.equal(started(sent).length, 1);
    assert.equal(JSON.parse(started(sent)[0].body).provider, "claude");
    await page.reload();
    const get = dialog(page).getByRole("button", { name: "Get sign-in page" });
    await get.waitFor();
    // A start reads the account list first, then posts.
    await page.waitForTimeout(1_000);
    assert.equal(started(sent).length, 1, "the reload started a sign-in");
    await get.click();
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    assert.equal(started(sent).length, 2);
  },

  async "a hidden tab asks nothing, and a sign-in forgotten meanwhile is not said to have worked"({
    open,
  }) {
    let reads = 0;
    let isForgotten = false;
    const state = { end: null };
    const page = await open("accounts", {
      prepare: async (p) => {
        await p.addInitScript(hideable);
        // An account that is new since can be another tab's.
        await arrives(p, state);
        await p.route("**/admin/v0/sign-ins/*", (route) => {
          if (route.request().method() !== "GET") return route.fallback();
          reads += 1;
          if (!isForgotten) return route.fallback();
          return route.fulfill(refusal(404, "not_found", "no such sign-in"));
        });
      },
    });
    await signInFrom(page);
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    await until(() => reads > 0, "the first status read");
    await page.evaluate(() => window.setHidden(true));
    isForgotten = true;
    state.end = { status: "completed" };
    reads = 0;
    // A shown tab asks every two seconds.
    await page.waitForTimeout(2_500);
    assert.equal(reads, 0, "a hidden tab asked");
    const asked = page.waitForRequest(/\/admin\/v0\/sign-ins\//);
    const returned = Date.now();
    await page.evaluate(() => window.setHidden(false));
    await asked;
    // The next two-second poll is more than a second away by now.
    const wait = Date.now() - returned;
    assert.ok(wait < 500, `the tab asked ${wait} ms after it came back`);
    await dialog(page).getByText("The sign-in’s result is not available").waitFor();
    assert.equal(reads, 1);
    assert.equal(await dialog(page).getByText("Claude account added").count(), 0);
  },

  async "a late answer about a sign-in that was left does not end the next one"({ open }) {
    let release;
    const released = new Promise((resolve) => (release = resolve));
    const reads = [];
    const page = await open("accounts", {
      prepare: (p) =>
        p.route("**/admin/v0/sign-ins/*", async (route) => {
          if (route.request().method() !== "GET") return route.fallback();
          reads.push(route.request().url());
          if (reads.at(-1) !== reads[0]) return route.fallback();
          await released;
          // The page may have dropped the request by now.
          await route.fulfill({ json: { status: "failed", error: "the first one" } }).catch(() => {});
        }),
    });
    await signInFrom(page);
    await until(() => reads.length === 1, "the first sign-in's status read");
    await dialog(page).getByRole("button", { name: "Back", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await until(() => reads.length === 2, "the next sign-in's status read");
    release();
    await until(() => reads.length === 3, "one more");
    await dialog(page).getByText(/^Waiting for approval/).waitFor();
    assert.equal(await dialog(page).getByText("the first one").count(), 0);
  },

  async "an account that the provider refuses is said, and signed in to again without a read"({
    open,
  }) {
    let state;
    let asked = 0;
    const page = await open("accounts", {
      prepare: async (p) => {
        state = await ending(p);
        await arrives(p, state);
        await p.route("**/admin/v0/probes", (route) => {
          asked += 1;
          return route.fulfill({ json: { status_code: 401, header: {}, body: "{}" } });
        });
      },
    });
    await signInFrom(page);
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    state.end = { status: "completed" };
    await dialog(page).getByText("Claude refused this account").waitFor();
    await dialog(page).getByText(/rejected the account's token \(HTTP 401\)/).first().waitFor();
    assert.equal(asked, 1);
    state.end = null;
    await dialog(page).getByRole("button", { name: "Retry" }).click();
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    state.end = { status: "completed" };
    // Within two minutes of the last check: the refusal of the old token is not shown for the new.
    await dialog(page).getByText("Claude account added").waitFor();
    assert.equal(asked, 1);
    await dialog(page).getByRole("button", { name: "Add another" }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).waitFor();
  },

  async "a check of the old token that ends after the new sign-in is not its result"({ open }) {
    const name = "review@studio.example";
    let state;
    let release;
    const released = new Promise((resolve) => (release = resolve));
    const { page } = await details(open, name, {
      prepare: async (p) => {
        state = await ending(p);
        await accounts(p, (list) =>
          list.map((a) =>
            a.email === name && state.end ? { ...a, updated_at: new Date().toISOString() } : a,
          ),
        );
        await p.route("**/admin/v0/probes", async (route) => {
          await released;
          await route.fulfill({ json: { status_code: 401, header: {}, body: "{}" } });
        });
      },
    }, "Claude");
    const held = page.waitForRequest((r) => r.url().endsWith("/admin/v0/probes"));
    await page.getByRole("button", { name: "Check quota", exact: true }).click();
    await held;
    await signInFrom(page);
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    state.end = { status: "completed" };
    const again = dialog(page).getByText("Signed in to the Claude account again");
    await again.waitFor();
    const answered = page.waitForResponse((r) => r.url().endsWith("/admin/v0/probes"));
    release();
    await (await answered).finished();
    // Long enough for the page to take the answer and draw what follows.
    await page.waitForTimeout(500);
    assert.ok(await again.isVisible());
    assert.equal(await dialog(page).getByText(/refused this account/).count(), 0);
  },

  async "accounts that cannot be read after a sign-in are said, and read again"({ open }) {
    let state;
    let isDown = true;
    const page = await open("accounts", {
      prepare: async (p) => {
        state = await ending(p);
        await arrives(p, state);
        await p.route("**/admin/v0/credentials", (route) =>
          state.end && isDown
            ? route.fulfill(refusal(500, "internal", "The accounts cannot be read."))
            : route.fallback(),
        );
      },
    });
    await signInFrom(page);
    await dialog(page).getByRole("link", { name: "Open sign-in page" }).waitFor();
    state.end = { status: "completed" };
    await dialog(page).getByText("Claude account added").waitFor();
    await dialog(page).getByText(/Could not load accounts/).waitFor();
    isDown = false;
    await dialog(page).getByRole("button", { name: "Retry" }).click();
    await dialog(page).getByText("new@example.invalid").waitFor();
  },

  async "a sign-in that the server lacks is said, and not offered again"({ open }) {
    const page = await open("accounts", {
      prepare: (p) =>
        p.route("**/admin/v0/sign-ins", (route) =>
          route.fulfill(refusal(404, "provider_not_found", "no such provider")),
        ),
    });
    await signInFrom(page);
    await dialog(page).getByText("Claude sign-in is not available on this server.").first().waitFor();
    await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "Add account" }).click();
    await dialog(page).getByText("Codex", { exact: true }).waitFor();
    assert.equal(await dialog(page).getByText("Claude", { exact: true }).count(), 0);
  },

  async "an address that is no web page is not offered, and its sign-in is cancelled"({ open }) {
    const page = await open("accounts", {
      prepare: (p) =>
        p.route("**/admin/v0/sign-ins", async (route) => {
          const response = await route.fetch();
          const json = { ...(await response.json()), url: "javascript:alert(1)" };
          await route.fulfill({ response, json });
        }),
    });
    const sent = writes(page);
    await signInFrom(page);
    await dialog(page).getByText("The server returned an unsafe sign-in URL.").first().waitFor();
    assert.equal(await dialog(page).getByRole("link", { name: "Open sign-in page" }).count(), 0);
    await until(() => cancelled(sent).length === 1, "the cancellation");
  },
};
connectFlows["a check of the old token that ends after the new sign-in is not its result"].mock = [
  "--scenario",
  "cases",
];
connectFlows["a Copilot sign-in shows GitHub's page and the code, and restores the account"].mock = [
  "--scenario",
  "cases",
];
