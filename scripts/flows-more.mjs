// The flows of flows-check.mjs for a key's test, the undo of a save, the configuration as a file
// and a failed request's text.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { configure, dialog, rows, shows } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";

const gone = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });

const advanced = async (page) => {
  await page.getByRole("button", { name: "Settings" }).click();
  await dialog(page).getByRole("button", { name: "Advanced" }).click();
};

export const moreFlows = {
  async "a typed key is tested: works, its models are used, a changed key is refused"({ open }) {
    const page = await open("accounts");
    await page.getByRole("button", { name: "Add account" }).click();
    await dialog(page).getByText("API key", { exact: true }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    const field = (name) => dialog(page).getByRole("textbox", { name, exact: true });
    await field("URL").fill("https://flow.example.invalid/v1");
    const secret = dialog(page).getByRole("textbox", { name: /^API key/ });
    await secret.fill("sk-flow-0123456789");
    const test = dialog(page).getByRole("button", { name: "Test", exact: true });
    await test.click();
    await dialog(page).getByText("The key works: 3 models listed.").waitFor();
    await dialog(page).getByRole("button", { name: "Use these models" }).click();
    assert.equal(await field("Models").inputValue(), "gpt-5-codex, gpt-5, gpt-5-mini");
    await secret.fill("sk-refused");
    await dialog(page).getByText("The key works").waitFor({ state: "detached" });
    await test.click();
    await dialog(page).getByText("Refused (HTTP 401): Incorrect API key provided.").waitFor();
    assert.equal(page.url().includes("sk-"), false);
  },

  async "a stored key is tested with the server's own copy"({ open }) {
    const page = await open("accounts?provider=openai-compatibility&tab=keys");
    await rows(page).filter({ hasText: "openrouter" }).getByRole("button").last().click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const [sent] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith("/probes")),
      dialog(page).getByRole("button", { name: "Test", exact: true }).click(),
    ]);
    const probe = sent.postDataJSON();
    assert.equal(probe.header.Authorization, "Bearer $TOKEN$");
    assert.ok(probe.auth_index);
    await dialog(page)
      .getByText(/^The key works/)
      .waitFor();
  },

  async "an alias that was added is undone from its toast"({ open }) {
    const page = await open("models");
    await page.getByRole("button", { name: "Add alias" }).click();
    await dialog(page).getByRole("textbox", { name: "Model" }).fill("claude-opus-4-1");
    await dialog(page).getByRole("textbox", { name: "Alias" }).fill("flow-undone");
    await dialog(page).getByRole("button", { name: "Add", exact: true }).click();
    await gone(page);
    await page.getByRole("button", { name: "Aliases and exclusions" }).click();
    const row = rows(page).filter({ hasText: "flow-undone" });
    await row.waitFor();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await shows(page, "Change undone.");
    await row.waitFor({ state: "detached" });
  },

  async "the configuration is exported without secrets and imported after its preview"({ open }) {
    const page = await open("overview");
    await advanced(page);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog(page).getByRole("button", { name: "Export" }).click(),
    ]);
    assert.match(download.suggestedFilename(), /^cooker-config-\d{4}-\d{2}-\d{2}\.json$/);
    const text = await readFile(await download.path(), "utf8");
    assert.match(text, /"\$secret"/);
    assert.equal(/sk-[\w-]{8}/.test(text), false);

    const file = JSON.parse(text);
    file.resources = file.resources.filter((r) => r.kind !== "client-key");
    await dialog(page).getByRole("button", { name: "Import" }).click();
    await dialog(page)
      .locator('input[type="file"]')
      .setInputFiles({
        name: "config.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(file)),
      });
    await dialog(page).getByText("Resources removed").waitFor();
    await dialog(page).getByRole("button", { name: "Import", exact: true }).click();
    await shows(page, "Configuration imported.");
  },

  async "a failed request's text is shown, and gone once the page is left"({ open }) {
    const page = await open("overview");
    await configure(page, [
      { op: "set", path: "observability/usage/usage-statistics-enabled", value: true },
    ]);
    const record = {
      timestamp: new Date().toISOString(),
      request_id: "flowfail",
      model: "flow-model",
      failed: true,
      fail: { status_code: 529, body: "flow-failure-text" },
    };
    let records = [record];
    await page.route("**/usage/queue/drain*", (route) => {
      const json = { records };
      records = [];
      return route.fulfill({ json });
    });
    await page.goto(new URL("#activity?view=logs", page.url()).href);
    await page.reload();
    await page.getByRole("button", { name: "Start" }).click();
    await rows(page).filter({ hasText: "flow-model" }).getByRole("link").click();
    await shows(page, "flow-failure-text");
    const kept = () =>
      page.evaluate(
        () => `${location.href} ${JSON.stringify(localStorage)} ${JSON.stringify(sessionStorage)}`,
      );
    assert.equal((await kept()).includes("flow-failure-text"), false);
    // Within the app: a reload would drop it whatever the page did.
    await page.evaluate(() => (location.hash = "#models"));
    await pageTitle(page, "Models").waitFor();
    await page.evaluate(() => (location.hash = "#activity?view=logs&request=flowfail"));
    await shows(page, "Live requests are off");
    assert.equal(await page.getByText("flow-failure-text").count(), 0);
  },
};
