// The flows of flows-check.mjs in the frame around every page: side nav, title row, lost server.
import assert from "node:assert/strict";
import { open } from "./flows-kit.mjs";

// The side nav's entries, each with the title of its page and its address.
const PAGES = [
  ["Overview", "#overview"],
  ["Accounts", "#accounts"],
  ["Provider keys", "#accounts?view=providers"],
  ["Client keys", "#clients"],
  ["Models", "#models"],
  ["Payload rules", "#models?view=payload"],
  ["Usage", "#activity"],
  ["Logs", "#activity?view=logs"],
  ["Settings", "#settings"],
];

export const shellFlows = {
  async "the side nav lists every page in order, and each title sits at one place"(browser, base) {
    const page = await open(browser, base, "settings");
    // The brand is a link to the first page as well.
    const links = page.locator('a[href^="#"]:not([role=main] a)');
    const names = PAGES.map(([name]) => name);
    const listed = (await links.allInnerTexts()).map((text) => text.trim());
    assert.deepEqual(listed.filter((text) => names.includes(text)), names);
    for (const gone of ["GitHub", "Go to page"])
      assert.equal(await page.getByText(gone, { exact: true }).count(), 0, gone);
    for (const [name, hash] of PAGES) {
      await links.filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).click();
      await page.waitForURL((url) => url.hash === hash);
      const heading = page.getByRole("heading", { level: 1, name, exact: true });
      await heading.waitFor();
      const box = await heading.boundingBox();
      const middle = box.y + box.height / 2;
      assert.ok(Math.abs(middle - 40) <= 1, `${name}: title middle at ${middle}`);
      // A view of the same route is not a new page: the focus stays on its link.
      if (hash.includes("view=")) continue;
      await page.waitForFunction(() =>
        document.activeElement?.matches('[role=main] :is(h1, [aria-level="1"])'),
      );
    }
  },

  async "secondary buttons go into the menu when they do not fit beside the title"(browser, base) {
    const page = await open(browser, base, "models");
    const button = page.getByRole("button", { name: "Exclude model", exact: true });
    await button.waitFor();
    // Less than the widest side nav leaves of the narrowest window that is no phone (348 px).
    await page.evaluate(() => {
      document.querySelector("[role=main]").style.maxWidth = "320px";
    });
    await button.waitFor({ state: "detached" });
    const title = await page.getByRole("heading", { level: 1 }).first().boundingBox();
    const add = await page.getByRole("button", { name: "Add alias", exact: true }).boundingBox();
    assert.ok(Math.abs(title.y + title.height / 2 - (add.y + add.height / 2)) <= 1, "not one row");
    await page.evaluate(() => {
      document.querySelector("[role=main]").style.maxWidth = "";
    });
    await button.waitFor();
  },

  async "a banner says that the server is gone, and leaves when it answers"(browser, base) {
    // Settings does not poll, so only the banner's own check can notice the server again.
    const page = await open(browser, base, "settings");
    const banner = page.getByRole("alert").filter({ hasText: "Connection lost" });
    await page.getByRole("switch").first().waitFor();
    assert.equal(await banner.count(), 0);
    const down = (route) => route.abort();
    await page.route("**/healthz", down);
    await page.route("**/admin/v0/**", down);
    await page.getByRole("link", { name: "Client keys", exact: true }).click();
    await banner.waitFor();
    await page.unroute("**/healthz", down);
    await page.unroute("**/admin/v0/**", down);
    await banner.waitFor({ state: "detached", timeout: 15_000 });
  },

  async "one failed request does not say that the server is gone"(browser, base) {
    const page = await open(browser, base, "settings");
    await page.getByRole("switch").first().waitFor();
    const asked = page.waitForResponse("**/healthz");
    await page.route("**/admin/v0/config/resources/client-key", (route) => route.abort());
    await page.getByRole("link", { name: "Client keys", exact: true }).click();
    assert.equal((await asked).status(), 200);
    assert.equal(await page.getByText("Connection lost").count(), 0);
  },

  async "language and preferences are in the side nav's footer"(browser, base) {
    const page = await open(browser, base, "overview");
    await page.getByRole("button", { name: "Preferences", exact: true }).click();
    await page.getByRole("dialog").getByText("Keyboard shortcuts").first().waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "Language", exact: true }).click();
    await page.getByText("繁體中文", { exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "概覽" }).waitFor();
  },
};
