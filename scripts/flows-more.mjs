// The flows of flows-check.mjs for a key's test, the undo of a save, the configuration as a file,
// a failed request's text and copying over plain HTTP.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { configure, dashboard, dialog, KEY, rows, shows, until, writes } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";
import { signIn } from "./sign-in.mjs";

const gone = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });

const advanced = async (page) => {
  await page.getByRole("button", { name: "Settings" }).click();
  await dialog(page).getByRole("button", { name: "Advanced" }).click();
};

/** Makes the page one opened over plain HTTP; the test alone still reads the real clipboard. */
async function withoutClipboard(page) {
  await page.context().grantPermissions(["clipboard-read"]);
  await page.addInitScript(() => {
    window.realClipboard = navigator.clipboard;
    Object.defineProperty(Navigator.prototype, "clipboard", { value: undefined });
  });
}

export const moreFlows = {
  async "over plain HTTP a key and a tool's settings are copied, and the focus stays"({ open }) {
    const page = await open("clients", { prepare: withoutClipboard });
    const clipboard = () => page.evaluate(() => window.realClipboard.readText());
    const hasFocus = (locator) => locator.evaluate((node) => node === document.activeElement);
    const row = rows(page).first();
    const copy = row.getByRole("button", { name: /^Copy: / });
    await copy.click();
    await page.getByText("Copied.", { exact: true }).first().waitFor();
    const key = await clipboard();
    assert.ok(key);
    assert.ok(await hasFocus(copy), "the row's Copy lost the focus");
    await row.getByRole("button", { name: /^Show: / }).click();
    // The tooltip has the whole key as well.
    await row.getByText(key, { exact: true }).first().waitFor();

    await row.getByRole("button", { name: /^Set up a tool: / }).click();
    await dialog(page).getByText("Claude Code", { exact: true }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    const settings = dialog(page).getByRole("button", { name: "Copy settings" });
    await settings.press("Enter");
    await until(
      async () => (await clipboard()).includes(`export ANTHROPIC_AUTH_TOKEN='${key}'`),
      "the settings with the full key",
    );
    assert.ok(await hasFocus(settings), "Copy settings lost the focus");
    assert.equal(await page.locator("dialog[open]").count(), 1);
  },

  async "a typed key is tested: works, its models are used, a changed key is refused"({ open }) {
    const page = await open("accounts");
    await page.getByRole("button", { name: "Add account" }).click();
    await dialog(page).getByText("API key", { exact: true }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    const field = (name) => dialog(page).getByRole("textbox", { name, exact: true });
    await field("URL").fill("https://flow.example.invalid/v1");
    const secret = field("API key");
    await secret.fill("sk-flow-0123456789");
    const test = dialog(page).getByRole("button", { name: "Test", exact: true });
    await test.click();
    await dialog(page).getByText("The key works: 3 models listed.").waitFor();
    await dialog(page).getByRole("button", { name: "Use these models" }).click();
    for (const model of ["gpt-5-codex", "gpt-5", "gpt-5-mini"])
      await dialog(page).getByRole("button", { name: `Remove ${model}`, exact: true }).waitFor();
    await secret.fill("sk-refused");
    await dialog(page).getByText("The key works").waitFor({ state: "detached" });
    await test.click();
    await dialog(page).getByText("Refused (HTTP 401): Incorrect API key provided.").waitFor();
    assert.equal(page.url().includes("sk-"), false);
  },

  async "a stored key is tested with the server's own copy"({ open }) {
    const page = await open("accounts?provider=openai-compatibility");
    await rows(page).filter({ hasText: "openrouter" }).getByRole("button", { name: /^Edit: / }).click();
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
    await page.getByRole("button", { name: "Add alias", exact: true }).click();
    await dialog(page).getByRole("combobox", { name: "Model" }).fill("claude-opus-4-1");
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

    await dialog(page).getByRole("button", { name: "Import" }).click();
    const sent = writes(page);
    const imports = () => sent.filter((w) => w.line.endsWith("/config/import")).length;
    const choose = (file) =>
      dialog(page)
        .locator('input[type="file"]')
        .setInputFiles({
          name: "config.json",
          mimeType: "application/json",
          buffer: Buffer.from(JSON.stringify(file)),
        });
    const importButton = dialog(page).getByRole("button", { name: "Import", exact: true });

    // A file without the management key would lock the operator out: it is not imported.
    const locking = JSON.parse(text);
    delete locking.resources.find((r) => r.id === "management").spec["secret-key"];
    await choose(locking);
    await shows(page, /This file has no management key/);
    await importButton.click();
    assert.equal(imports(), 1, "the preview alone was sent");

    const file = JSON.parse(text);
    const clientKeys = file.resources.filter((r) => r.kind === "client-key").length;
    file.resources = file.resources.filter((r) => r.kind !== "client-key");
    const provider = file.resources.find((r) => r.kind === "provider");
    delete provider.spec.keys[0]["api-key"];
    await choose(file);
    const counted = async (label, n) => {
      const term = dialog(page).locator("dt", { hasText: label });
      const value = term.locator("xpath=following-sibling::dd[1]");
      await until(async () => (await value.innerText()).trim() === String(n), `${label}: ${n}`);
    };
    await counted("Resources removed", clientKeys);
    await counted("Keys deleted from changed entries", 1);
    await importButton.click();
    await shows(page, "Configuration imported.");
    const after = await page.evaluate(
      async (headers) => (await fetch("/admin/v0/config/export", { headers })).json(),
      await dashboard(page),
    );
    const held = (kind, id) => after.resources.find((r) => r.kind === kind && r.id === id);
    assert.equal(after.resources.filter((r) => r.kind === "client-key").length, 0);
    assert.equal(held("provider", provider.id).spec.keys[0]["api-key"], undefined);
    assert.equal(held("setting", "management").spec["secret-key"], "$secret");
  },

  async "an import that needs a restart says so before and after"({ open }) {
    const page = await open("overview");
    await advanced(page);
    const file = await page.evaluate(async (headers) => {
      const exported = await (await fetch("/admin/v0/config/export", { headers })).json();
      exported.resources.find((r) => r.kind === "setting" && r.id === "server").spec.port = 9000;
      return JSON.stringify(exported);
    }, await dashboard(page));
    await dialog(page).getByRole("button", { name: "Import" }).click();
    await dialog(page)
      .locator('input[type="file"]')
      .setInputFiles({
        name: "config.json",
        mimeType: "application/json",
        buffer: Buffer.from(file),
      });
    const restart = "Some changes apply after a server restart.";
    await dialog(page).getByText(restart).first().waitFor();
    await dialog(page).getByRole("button", { name: "Import", exact: true }).click();
    await shows(page, "Configuration imported.");
    await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
    await gone(page);
    await shows(page, restart);
  },

  async "live requests outlive the page, also a batch under way, and are gone after sign-out"({
    open,
  }) {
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
    const late = { ...record, request_id: "flowlate", model: "late-model" };
    let takes = 0;
    let release;
    const released = new Promise((resolve) => (release = resolve));
    await page.route("**/usage/queue/drain*", async (route) => {
      takes += 1;
      const records = [[record], [late]][takes - 1] ?? [];
      if (takes === 2) await released;
      await route.fulfill({ json: { records } });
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
    // The page is left while a read is under way; what that read brings is off the server's queue.
    await until(() => takes === 2, "a second read");
    const go = (hash) => page.evaluate((to) => (location.hash = to), hash);
    await go("#models");
    await pageTitle(page, "Models").waitFor();
    const answered = page.waitForResponse((r) => r.url().includes("/usage/queue/drain"));
    release();
    await answered;
    await go("#activity?view=logs");
    await rows(page).filter({ hasText: "late-model" }).waitFor();
    await rows(page).filter({ hasText: "flow-model" }).waitFor();
    // A read is due every 3 s once started, and nothing has started it again.
    await page.waitForTimeout(3_500);
    assert.equal(takes, 2);
    await page.getByRole("button", { name: "Resume updates" }).click();
    await until(() => takes > 2, "a read after Resume updates");
    assert.equal((await kept()).includes("flow-failure-text"), false);

    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await signIn(page, KEY);
    await pageTitle(page).waitFor();
    await go("#activity?view=logs");
    await shows(page, "Live requests are off");
    assert.equal(await rows(page).filter({ hasText: "flow-model" }).count(), 0);
  },
};
