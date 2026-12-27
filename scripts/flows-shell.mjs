// The flows of flows-check.mjs in the frame around every page: side nav, title row, sign-in and a
// lost server.
import assert from "node:assert/strict";
import { KEY, dialog, hold, shows, until } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";
import { signIn } from "./sign-in.mjs";

// The side nav's pages, each with the title of its page, its address and whether it is a route of
// its own rather than the second view of one.
const PAGES = [
  ["Overview", "#overview", true],
  ["Needs handling", "#attention", true],
  ["Accounts", "#accounts", true],
  ["Client keys", "#clients", true],
  ["Models", "#models", true],
  ["Payload rules", "#models?view=payload", false],
  ["Usage", "#activity", true],
  ["Logs", "#activity?view=logs", false],
];

export const shellFlows = {
  async "every side bar entry opens its page, with the title at one place"({ open }) {
    const page = await open("overview");
    const nav = page.getByRole("navigation", { name: "Side navigation" });
    const places = [];
    for (const [name, hash, isRoute] of [...PAGES.slice(1), PAGES[0]]) {
      // The entry that needs handling carries its count.
      await nav.getByRole("link", { name: new RegExp(`^${name}( \\d+)?$`) }).click();
      await page.waitForURL((url) => url.hash === hash);
      const title = pageTitle(page, name);
      await title.waitFor();
      const box = await title.boundingBox();
      places.push(`${Math.round(box.x)},${Math.round(box.y + box.height / 2)}`);
      // A view of the same route is not a new page: the focus stays on its link.
      if (isRoute)
        await page.waitForFunction(() =>
          document.activeElement?.matches('[role=main] :is(h1, [aria-level="1"])'),
        );
    }
    assert.equal(new Set(places).size, 1, `titles at ${places.join(" ")}`);
    await nav.getByRole("button", { name: "Settings" }).click();
    await dialog(page).getByRole("heading", { name: "Routing" }).waitFor();
  },

  async "a wrong key is said, and the right one signs in after it"({ visit }) {
    const page = await visit("overview");
    await signIn(page, "wrong");
    await shows(page, "Wrong key.");
    assert.equal(await page.getByRole("navigation").count(), 0);
    await signIn(page, KEY);
    await pageTitle(page, "Overview").waitFor();
  },

  async "nothing stands in the top layer but an open dialog and a toast that is shown"({ open, visit }) {
    // A password manager turns its menu off on a page that holds the top layer without need.
    const top = (page) =>
      page.evaluate(() =>
        [...document.querySelectorAll(":modal, :popover-open")].map((e) => e.tagName),
      );
    const outside = await visit("overview");
    await outside.getByRole("textbox", { name: /Management key/ }).waitFor();
    assert.deepEqual(await top(outside), []);
    const page = await open("clients");
    assert.deepEqual(await top(page), []);
    await page.getByRole("button", { name: "Add key", exact: true }).first().click();
    await dialog(page).waitFor();
    assert.deepEqual(await top(page), ["DIALOG"]);
    await dialog(page).getByRole("textbox", { name: "Name" }).fill("flow");
    await dialog(page).getByRole("button", { name: "Add and copy" }).click();
    await until(async () => (await top(page)).includes("DIV"), "the toast in the top layer");
  },

  async "a row menu opens with the keyboard, and gives the focus back when it closes"({ open }) {
    const page = await open("clients");
    // Narrow enough that a row keeps its actions in a menu.
    await page.setViewportSize({ width: 390, height: 900 });
    const closed = () => page.locator("[popover]").count();
    const more = page.getByRole("button", { name: /^Actions for/ }).last();
    await more.focus();
    const before = await closed();
    await page.keyboard.press("ArrowDown");
    const first = page.getByRole("menuitem").first();
    await until(() => first.evaluate((e) => e === document.activeElement), "the first item focused");
    assert.ok((await closed()) > before, "the menu was in the page before it was opened");
    await page.keyboard.press("Escape");
    await until(() => more.evaluate((e) => e === document.activeElement), "the button focused again");
    await page.keyboard.press("Enter");
    await first.waitFor();
  },

  async "closed menus and dialogs are not in the page"({ open }) {
    // A password manager counts each of them, open or closed, and stops after about eight.
    const layers = (page) => page.locator("[popover], dialog").count();
    const page = await open("accounts?open=connect&connect=openai-compatibility");
    await dialog(page).waitFor();
    await until(async () => (await layers(page)) <= 7, "at most seven over the accounts");
    const settings = await open("overview?open=settings&section=access");
    await dialog(settings).waitFor();
    await until(async () => (await layers(settings)) <= 3, "at most three over the settings");

    // A row's tooltip does not stay behind once the pointer has left its button.
    const rows = await open("accounts");
    await rows.locator("a[data-row]").first().waitFor();
    const icons = rows.locator('[role=main] tbody button[aria-label*=": "]');
    const tooltip = rows.getByRole("tooltip").filter({ visible: true });
    // The filters' own popovers come with the cards.
    await rows.getByRole("combobox").first().waitFor();
    await rows.waitForTimeout(500);
    const before = await layers(rows);
    for (let i = 0; i < 8; i++) {
      await icons.nth(i).hover();
      await tooltip.first().waitFor();
      await rows.mouse.move(0, 0);
    }
    await until(async () => (await layers(rows)) <= before, "no tooltip left behind");
    // One taken down comes back, for the pointer and for the keyboard.
    await icons.first().hover();
    await tooltip.first().waitFor();
    await rows.mouse.move(0, 0);
    await tooltip.waitFor({ state: "detached" });
    await icons.first().focus();
    await rows.keyboard.press("Tab");
    await tooltip.first().waitFor();

    // Nor behind a button that is disabled, here by a write under way. Pressed without focus.
    await rows.reload();
    await rows.locator("a[data-row]").first().waitFor();
    await rows.getByRole("combobox").first().waitFor();
    await hold(rows, "/admin/v0/credentials/**");
    await rows
      .getByRole("button", { name: /^Refresh token: / })
      .first()
      .evaluate((e) => e.click());
    const off = rows.locator('[role=main] tbody button[aria-label^="Delete: "][aria-disabled=true]');
    await off.nth(2).waitFor();
    await rows.waitForTimeout(500);
    const held = await layers(rows);
    for (let i = 0; i < 3; i++) {
      await off.nth(i).hover();
      await tooltip.first().waitFor();
      await rows.mouse.move(0, 0);
    }
    await until(async () => (await layers(rows)) <= held, "no tooltip left by a disabled button");
  },

  async "a banner says that the server is gone, and leaves when it answers"({ open }) {
    const page = await open("overview");
    const banner = page.getByRole("alert").filter({ hasText: "Connection lost" });
    await page.getByRole("heading", { name: "Providers" }).waitFor();
    assert.equal(await banner.count(), 0);
    const down = (route) => route.abort();
    await page.route("**/healthz", down);
    await page.route("**/admin/v0/**", down);
    await page.getByRole("link", { name: "Client keys", exact: true }).click();
    await banner.waitFor();
    await page.unroute("**/healthz", down);
    await page.unroute("**/admin/v0/**", down);
    // The banner's own check asks every 10 s.
    await banner.waitFor({ state: "detached", timeout: 15_000 });
    await page.getByRole("button", { name: /^Revoke: …/ }).first().waitFor();
  },

  async "no table is wider than its place, also beside the details"({ open }) {
    // The tables that scroll sideways, but for a chart's own, which only a screen reader meets.
    const wide = (page) =>
      page.evaluate(() => {
        return [...document.querySelectorAll("[role=main] *")]
          .filter((e) => e.querySelector("table") && /auto|scroll/.test(getComputedStyle(e).overflowX))
          .filter((e) => e.scrollWidth > e.clientWidth && e.parentElement.clientWidth > 1)
          .map((e) => `${e.scrollWidth} in ${e.clientWidth}`);
      });
    // With `details`, they stay open at every width: beside the page, or as a phone's sheet.
    const sweep = async (page, what, details) => {
      await page.locator("table").first().waitFor({ timeout: 15_000 });
      for (const width of [1440, 1280, 1100, 1024, 900, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        // The details first: once they stand where this width puts them, the page is drawn for it.
        if (details)
          await (width >= 1024
            ? page.getByRole("button", { name: "Close details" })
            : page.getByRole("dialog", { name: details })
          ).waitFor();
        // The page takes a moment to be drawn for the new width.
        await page.waitForTimeout(150);
        await until(async () => !(await wide(page)).length, `${what} to fit at ${width} px`);
      }
    };
    const hashes = ["accounts", "clients", "models", "activity", "activity?view=logs&tab=app"];
    await Promise.all(hashes.map(async (hash) => sweep(await open(hash), hash)));
    const details = [
      ["accounts", "a[data-row]", /^Details of /],
      ["models", "a[data-model]", /./],
      ["models?view=payload", "a[data-rule]", /./],
    ];
    for (const [hash, link, name] of details) {
      const page = await open(hash);
      await page.locator(link).first().click();
      await page.getByRole("button", { name: "Close details" }).waitFor();
      await sweep(page, `${hash} with details`, name);
    }
    const live = await open("activity?view=logs");
    await live.getByRole("button", { name: "Start" }).click();
    await sweep(live, "live requests");
  },

  async "on a computer no page and no details has a menu button"({ open }) {
    // The "⋯" buttons, by the names their menus go by.
    const menus = (page) =>
      page
        .getByRole("button", { name: /^(More actions|More batch actions|Actions for )/ })
        .count();
    // Each with what only a row that has its data holds: a loading table has no buttons yet.
    for (const [hash, real] of [
      ["accounts", "a[data-row]"],
      ["clients", "tbody button"],
      ["models", "a[data-model]"],
      ["models?tab=rules", "tbody button"],
      ["activity", "tbody a"],
      ["activity?view=logs&tab=app", "a[data-log]"],
    ]) {
      const page = await open(hash);
      await page.locator(`[role=main] ${real}`).first().waitFor();
      assert.equal(await menus(page), 0, hash);
      await page.setViewportSize({ width: 1024, height: 900 });
      await page.waitForTimeout(150);
      assert.equal(await menus(page), 0, `${hash} at 1024 px`);
    }
    for (const filter of ["", "?q=openrouter"]) {
      const page = await open(`accounts${filter}`);
      await page.locator("a[data-row]").first().click();
      const panel = page.locator('[aria-label^="Details of"]').filter({
        has: page.getByRole("button", { name: "Close details" }),
      });
      await panel.getByRole("button", { name: /^Delete/ }).waitFor();
      // The rows beside it have less room, and still no menus.
      assert.equal(await menus(page), 0, `details ${filter}`);
    }
  },
};
