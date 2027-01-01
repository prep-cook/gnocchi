// The flows of flows-check.mjs on one account's models and its test. The mock's cases are in
// tools/mock/accountTest.mjs.
import assert from "node:assert/strict";
import { card, rowsOf } from "./flows-accounts.mjs";
import { button, closed, details, isOff } from "./flows-credits.mjs";
import { answer, dialog, hold, shows, until, writes } from "./flows-kit.mjs";

/** An `open` that takes the signed-in `page` to another address. */
const goTo = (page) => async (hash) => {
  await page.evaluate((to) => void (location.hash = to), hash);
  return page;
};

/** Leaves by the button at the foot; the other one of this name is the cross. */
const close = async (page) => {
  await button(dialog(page), "Close").last().click();
  await closed(page);
};

/** Stops the poll, as a hidden tab does; gives how often the accounts were read since. */
const readsOf = async (page) => {
  await page.evaluate(() =>
    Object.defineProperty(document, "visibilityState", { value: "hidden" }),
  );
  let reads = 0;
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === "GET" && pathname === "/admin/v0/credentials") reads++;
  });
  return () => reads;
};

export const singleFlows = {
  async "an account's models are searched and copied; a disabled account says why it has none"({
    open,
  }) {
    const { page } = await details(open, "docs-bot@studio.example");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await button(page, "Models").click();
    const models = dialog(page);
    await models.getByText("2 models, 1 excluded", { exact: true }).waitFor();
    await models.getByRole("textbox", { name: "Search models" }).fill("MINI");
    // The line above the list; the page's live region says the same.
    await models.locator("span").filter({ hasText: /^1 result$/ }).waitFor();
    await models.getByText("Excluded", { exact: true }).waitFor();
    assert.equal(await models.getByText("gpt-5-codex", { exact: true }).count(), 0);
    await button(models, "Copy ID: gpt-5-mini").click();
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    await until(async () => (await clipboard()) === "gpt-5-mini", "the name in the clipboard");
    await models.getByRole("textbox", { name: "Search models" }).fill("no such model");
    await models.getByText("No models match", { exact: true }).waitFor();
    await close(page);

    await details(goTo(page), "spare-02@studio.example");
    await button(page, "Models").click();
    await dialog(page).getByText("A disabled account serves no models.", { exact: false }).waitFor();
  },

  async "a test names the model that answered, and closing the dialog ends one under way"({ open }) {
    const { page } = await details(open, "docs-bot@studio.example");
    const sent = writes(page);
    await button(page, "Test account").click();
    const test = dialog(page);
    await test.getByText(/one real request, which counts towards the account's usage/).waitFor();
    assert.deepEqual(sent, [], "tested without a press");
    await test.getByRole("combobox", { name: "Model" }).fill("gpt-5");
    await page.getByRole("option", { name: "gpt-5", exact: true }).click();
    const reads = await readsOf(page);
    await button(test, "Test").click();
    await test.getByText(/^Works: gpt-5 answered in /).waitFor();
    await until(() => reads() > 0, "the accounts read after the test");
    assert.deepEqual(
      sent.map(({ body }) => JSON.parse(body)),
      [{ model: "gpt-5" }],
    );

    await hold(page, "/test");
    await button(test, "Test").click();
    await until(() => sent.length === 2, "the second test");
    const ended = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/test"));
    await close(page);
    await ended;
  },

  async "a test offers only the models that can be tested, and is off without one"({ open }) {
    const { page } = await details(open, "docs-bot@studio.example");
    const only = (...names) =>
      answer(page, "/models", (body) => ({
        ...body,
        models: body.models.map((m) => ({ ...m, testable: names.includes(m.id) })),
      }));
    await only("gpt-5");
    // A name typed before the models are read is still answered with them.
    let read;
    const isTyped = new Promise((resolve) => (read = resolve));
    await page.route("**/models", (route) => isTyped.then(() => route.fallback()));
    await button(page, "Test account").click();
    await dialog(page).getByRole("combobox", { name: "Model" }).fill("gpt-5");
    await page.waitForTimeout(200);
    read();
    const offered = page.getByRole("option", { name: "gpt-5", exact: true });
    await offered.waitFor();
    assert.equal(await page.getByRole("option").count(), 1);
    await offered.click();
    await close(page);

    await only();
    await button(page, "Test account").click();
    await dialog(page).getByText("This account serves no model that can be tested.").waitFor();
    assert.ok(await isOff(button(dialog(page), "Test")));
  },

  async "a test that Google refuses for a verification leaves one link to it, and one under Needs handling"({
    open,
  }) {
    const name = "ag-research@studio.example";
    const { page } = await details(open, name, undefined, "Antigravity");
    const verify = page.getByRole("link", { name: "Verify the account", exact: true });
    assert.equal(await verify.count(), 0);
    await button(page, "Test account").click();
    const test = dialog(page);
    await button(test, "Test").click();
    await test.getByText("gemini-3-pro-high: the provider answered HTTP 403").waitFor();
    await test.getByText(/Verify your account to continue/).waitFor();
    await close(page);
    await shows(page, "Verification needed");
    await verify.waitFor();
    // The quota check is refused for the same reason and adds no second link.
    await button(page, "Check quota").click();
    await shows(page, /^Usage read failed/);
    assert.equal(await verify.count(), 1);
    assert.match(await verify.getAttribute("href"), /^https:\/\/accounts\.google\.com\//);

    await page.getByRole("link", { name: /^Needs handling/ }).first().click();
    const due = page.getByRole("listitem").filter({ hasText: name });
    await due.getByRole("link", { name: "Verify", exact: true }).waitFor();

    // Reset there, the link that the quota check had found does not come back either.
    await due.getByRole("button").first().click();
    await button(page, "Reset cooldown").click();
    await shows(page, "Cooldown reset.");
    await details(goTo(page), name, undefined, "Antigravity");
    assert.equal(await verify.count(), 0);
  },

  async "a test that works takes back the link that only a quota check had found"({ open }) {
    const { page } = await details(open, "ag-research@studio.example", undefined, "Antigravity");
    const verify = page.getByRole("link", { name: "Verify the account", exact: true });
    await button(page, "Check quota").click();
    await verify.waitFor();
    const works = { ok: true, status: 200, error: null, verification_url: null };
    await page.route("**/test", (route) =>
      route.fulfill({ json: { ...works, model: "gemini-3-pro-high", latency_ms: 900 } }),
    );
    await button(page, "Test account").click();
    const reads = await readsOf(page);
    await button(dialog(page), "Test").click();
    await dialog(page).getByText(/^Works: /).waitFor();
    await until(() => reads() > 0, "the accounts read after the test");
    await close(page);
    await verify.waitFor({ state: "detached" });
    assert.equal(await page.getByText(/^Usage read failed/).count(), 0);
  },

  async "a quota check links to Google's verification, and a reset of the cooldown takes it back"({
    open,
  }) {
    const { page } = await details(open, "ag-research@studio.example", undefined, "Antigravity");
    const verify = page.getByRole("link", { name: "Verify the account", exact: true });
    const sent = writes(page);
    await button(page, "Check quota").click();
    // The row's own button also names the account, after a colon.
    await page.getByRole("button", { name: /^Checked; again in [^:]+$/ }).waitFor();
    await shows(page, /Google asks you to verify this account/);
    await verify.waitFor();
    assert.match(await verify.getAttribute("href"), /^https:\/\/accounts\.google\.com\//);
    assert.equal(sent.length, 1);
    await button(page, "Reset cooldown").click();
    await button(dialog(page), "Reset cooldown").click();
    await verify.waitFor({ state: "detached" });
  },

  async "phone: the row's menu tests an account that is cooling down"({ open }) {
    const name = "ci-runner@studio.example";
    const page = await open(`accounts?q=${encodeURIComponent(name)}`, { phone: true });
    const row = rowsOf(card(page, "Codex")).filter({ hasText: name });
    await row.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Test account", exact: true }).click();
    await button(dialog(page), "Test").click();
    await dialog(page).getByText("gpt-5-codex: the provider answered HTTP 503").waitFor();
  },
};
for (const flow of Object.values(singleFlows)) flow.mock = ["--scenario", "cases"];
