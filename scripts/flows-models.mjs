// The flows of flows-check.mjs on the Models page.
import assert from "node:assert/strict";
import { accounts, many, open, serve } from "./flows-kit.mjs";

const rowsOf = (page) => page.locator("[role=main] tbody tr");
const search = (page, q) => page.evaluate((hash) => (location.hash = hash), `models?q=${q}`);

export const modelFlows = {
  async "a model no account or key can serve comes first, with the reason and where to go"(browser, base) {
    let isDisabled = true;
    const page = await open(browser, base, "models", (p) =>
      accounts(p, (list) =>
        many(list, 1, () => ({ type: "kimi", provider: "kimi", disabled: isDisabled })),
      ),
    );
    const rows = rowsOf(page);
    await rows.first().getByRole("button", { name: /^No account or key can serve these now/ }).waitFor();
    const kimi = rows.filter({ hasText: "kimi-k2-thinking" });
    await kimi.getByText("All accounts and keys disabled").first().waitFor();
    await kimi.locator('a[href="#accounts?provider=kimi"]').waitFor();
    await rows.filter({ hasText: "claude-haiku-4-5" }).getByText("Available").first().waitFor();
    // Meta has neither an account nor a key, which is no task: its models are at the end.
    await search(page, "muse-spark");
    await rows.first().getByRole("button", { name: /^Provider not connected/ }).waitFor();
    await rows.nth(1).locator('a[href="#accounts?open=connect"]').waitFor();
    await search(page, "kimi-k2-thinking");
    isDisabled = false;
    await kimi.getByText("Available").first().waitFor({ timeout: 30_000 });
  },

  async "a slow usage read and another provider's slow catalog hold up a provider's models 2 s at most"(browser, base) {
    let release;
    const held = new Promise((resolve) => (release = resolve));
    const isSlow = (url) =>
      url.pathname.endsWith("/usage/upstream-keys") ||
      (url.pathname.endsWith("/models/definitions") && url.searchParams.get("channel") === "codex");
    const page = await open(browser, base, "models?channel=claude&model=claude/claude-haiku-4-5", (p) =>
      p.route(isSlow, async (route) => {
        await held;
        await route.fallback();
      }),
    );
    // The skeleton's rows, or the models already.
    await rowsOf(page).first().waitFor();
    const start = Date.now();
    const haiku = rowsOf(page).filter({ hasText: "claude-haiku-4-5" });
    await haiku.waitFor({ timeout: 4_000 });
    // The linked model's panel comes with the rows.
    await page
      .getByRole("button", { name: "Close details" })
      .waitFor({ timeout: 4_000 - (Date.now() - start) });
    // What is not read calls no model down.
    await haiku.getByText("Available").first().waitFor();
    release();
  },

  async "Models lists what no key lists and what is not connected in groups of their own"(browser) {
    const base = await serve(["--scenario", "cases"], 4924);
    const page = await open(browser, base, "models?q=gemini-2.5-flash-lite");
    const rows = rowsOf(page);
    await rows.first().getByRole("button", { name: "Not listed by any key, 1 model" }).waitFor();
    await rows.nth(1).locator('a[href="#accounts?view=providers&provider=gemini"]').waitFor();
    await search(page, "muse-spark");
    await rows.first().getByRole("button", { name: "Provider not connected, 1 model" }).waitFor();
    await rows.nth(1).locator('a[href="#accounts?open=connect"]').waitFor();
  },

  async "Models drops columns only beside an open panel, and the page never scrolls sideways"(browser, base) {
    const page = await open(browser, base, "models?channel=claude");
    const output = page.getByRole("columnheader", { name: "Output" });
    const row = rowsOf(page).filter({ hasText: "claude-haiku-4-5" });
    const isPageWide = () =>
      page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    // A list between 560 and 900 px, without a panel.
    await page.setViewportSize({ width: 1000, height: 900 });
    await row.waitFor();
    await page.waitForTimeout(300);
    const { width } = await page.locator("[role=main]").boundingBox();
    assert.ok(width > 560 && width < 900, `the list has ${width} px`);
    assert.equal(await output.count(), 1);
    assert.equal(await isPageWide(), false);
    await page.setViewportSize({ width: 1320, height: 900 });
    await row.press("Enter");
    await page.getByRole("button", { name: "Close details" }).waitFor();
    await output.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Close details" }).click();
    await output.waitFor();
  },

  async "a payload rule opens beside the page, its title level with the page's, and gives focus back"(browser, base) {
    const page = await open(browser, base, "models?view=payload");
    const row = rowsOf(page).filter({ hasText: "gpt-5*" });
    await row.getByText("Always set").waitFor();
    await row.getByText("reasoning.effort").waitFor();
    await row.getByRole("link", { name: "gpt-5*" }).press("Enter");
    const title = page.getByRole("heading", { level: 2, name: "gpt-5*" });
    await title.waitFor();
    const middle = async (heading) => {
      const box = await heading.boundingBox();
      return box.y + box.height / 2;
    };
    const page1 = await middle(page.getByRole("heading", { level: 1 }));
    assert.ok(Math.abs(page1 - 40) <= 1, `the page's title is at ${page1} px`);
    assert.ok(Math.abs((await middle(title)) - page1) <= 1, "the panel's title is not level with it");
    await page.getByRole("button", { name: "Close details" }).click();
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-rule") === "override:0");
  },

  async "a payload rule is added field by field, and JSON values are stored as JSON"(browser, base) {
    const page = await open(browser, base, "models?view=payload");
    await page.getByRole("button", { name: "Add rule" }).click();
    const dialog = page.getByRole("dialog");
    const field = dialog.getByRole("textbox", { name: "Field", exact: true });
    const value = dialog.getByRole("textbox", { name: "Value", exact: true });
    const add = dialog.getByRole("button", { name: "Add", exact: true });
    await field.fill("max_tokens");
    await value.fill("32000");
    await dialog.getByRole("button", { name: "Add another field" }).click();
    await add.click();
    await dialog.getByText("Enter a field.").first().waitFor();
    await field.nth(1).fill("max_tokens");
    await add.click();
    await dialog.getByText("This field is already listed above.").first().waitFor();
    await field.nth(1).fill("user");
    await value.nth(1).fill('"42"');
    await add.click();
    await page.getByText("Rule added.").first().waitFor();
    await dialog.waitFor({ state: "detached" });
    await page.locator('a[data-rule="default:1"]').click();
    const panel = page.locator('[role=group][aria-label="Payload rule"]');
    await panel.getByText("max_tokens").first().waitFor();
    const text = (await panel.innerText()).replace(/\s+/g, " ");
    assert.ok(text.includes('"max_tokens": 32000'), text);
    assert.ok(text.includes('"user": "42"'), text);
    await panel.getByRole("button", { name: "Remove rule" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByText("Rule removed.").first().waitFor();
    assert.equal(await page.locator('a[data-rule="default:1"]').count(), 0);
  },
};
