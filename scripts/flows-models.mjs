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
};
