// The flows of flows-check.mjs in the frame around every page: side nav, title row, sign-in and a
// lost server.
import assert from "node:assert/strict";
import { dialog, hold, until } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";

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

// A password manager counts each of these, open or closed, and turns its menu off after about eight.
const layers = (page) => page.locator("[popover], dialog").count();

// The counts are exact. On a phone each is one more: the library keeps the side nav's closed drawer in
// every page, and it cannot be left out without a copy of the library's frame.
const DRAWER = 1;

const go = (page, hash) => page.evaluate((to) => void (location.hash = to), hash);

/** Resolves after two frames, so the media queries and size observers have seen the new viewport. */
const redrawn = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** Waits until the page, once its controls stand, has exactly `count` layers in it. */
async function holds(page, count, what) {
  await page.waitForTimeout(500);
  await until(async () => (await layers(page)) === count, `${count} layers in ${what}`);
}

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

  async "a page at rest has no layer in it"({ open, visit }) {
    const outside = await visit("overview");
    await outside.getByRole("textbox", { name: /Management key/ }).waitFor();
    await holds(outside, 0, "the sign-in form");
    const hashes = PAGES.map(([, hash]) => hash).concat("#models?tab=rules", "#activity?view=logs&tab=app");
    const walk = async (phone) => {
      const page = await open("accounts", { phone });
      await page.getByRole("combobox").first().waitFor();
      for (const hash of hashes) {
        await go(page, hash);
        await holds(page, phone ? DRAWER : 0, `${hash}${phone ? " on a phone" : ""}`);
      }
    };
    await Promise.all([walk(false), walk(true)]);
  },

  async "a dialog is the one layer over its page, whatever fields it has"({ open }) {
    const sections = ["routing", "access", "network", "requests", "logs", "advanced", "appearance"];
    const hashes = [
      "#models?open=alias",
      "#models?view=payload&open=add",
      ...sections.map((section) => `#overview?open=settings&section=${section}`),
    ];
    const buttons = [
      ["#clients", "Add key"],
      // On a phone a menu holds these.
      ["#clients", /^Edit: /, "computer"],
      ["#clients", /^Actions for/, "phone", "Edit"],
      ["#models", "Exclude model", "computer"],
      ["#models", /^Set price: /, "computer"],
    ];
    const walk = async (phone) => {
      const page = await open("overview", { phone });
      const one = (phone ? DRAWER : 0) + 1;
      const where = phone ? " on a phone" : "";
      for (const hash of hashes) {
        await go(page, hash);
        await dialog(page).waitFor();
        await holds(page, one, hash + where);
      }
      for (const [hash, name, only, item] of buttons) {
        if (only && only !== (phone ? "phone" : "computer")) continue;
        await go(page, hash);
        await page.locator("dialog[open]").waitFor({ state: "detached" });
        await page.getByRole("button", { name }).first().click();
        if (item) await page.getByRole("menuitem", { name: item, exact: true }).click();
        await dialog(page).waitFor();
        await page.mouse.move(0, 0);
        await holds(page, one, `${name}${where}`);
        await page.keyboard.press("Escape");
      }
      await page.locator("dialog[open]").waitFor({ state: "detached" });
      if (phone) {
        await page.getByRole("button", { name: "Open navigation" }).click();
        await dialog(page).getByRole("button", { name: "Search", exact: true }).click();
      } else await page.keyboard.press("Control+k");
      const palette = page.getByRole("dialog", { name: "Go to page" });
      await palette.locator("input").first().fill("request log");
      await palette.getByRole("option", { name: "Request log" }).waitFor();
      await holds(page, one, `"Go to page"${where}`);
    };
    await Promise.all([walk(false), walk(true)]);
  },

  async "each form of the account wizard is the one layer over its page"({ open }) {
    const field = (name) => (box) => box.getByRole("textbox", { name, exact: true });
    const button = (name) => (box) => box.getByRole("button", { name });
    // What `connect=` names, and what only the form it opens holds.
    const forms = [
      ["", button("Continue")],
      ["&connect=gemini", (box) => box.getByRole("heading", { name: "Add Gemini key" })],
      ["&connect=openai-compatibility", field("Name")],
      ["&connect=vertex", field("Region")],
    ];
    const signIns = [
      ["&connect=claude", (box) => box.getByText("Page won’t open after signing in?")],
      ["&connect=copilot", (box) => box.getByRole("heading", { name: "MOCK-CODE" })],
    ];
    const fromAfar = [["&connect=codex", button("Finish sign-in")]];
    const walk = async (phone, host) => {
      const page = await open("overview", { phone, host });
      const where = `${host ? " from another computer" : ""}${phone ? " on a phone" : ""}`;
      const show = async ([query, own], isAsked) => {
        // An open wizard does not read its address again, so each form gets a wizard of its own.
        await go(page, "#overview");
        await page.locator("dialog[open]").waitFor({ state: "detached" });
        await go(page, `#overview?open=connect${query}`);
        if (isAsked) await button("Get sign-in page")(dialog(page)).click();
        await own(dialog(page)).waitFor();
        await page.mouse.move(0, 0);
        await holds(page, (phone ? DRAWER : 0) + 1, `the wizard${query}${where}`);
      };
      if (!host) for (const form of forms) await show(form, false);
      for (const signIn of host ? fromAfar : signIns) await show(signIn, true);
    };
    const host = "remote.localhost";
    await Promise.all([walk(false), walk(true), walk(false, host), walk(true, host)]);
  },

  async "an open menu or list is one layer more, and works as before"({ open }) {
    const page = await open("accounts");
    const hasFocus = (locator) => locator.evaluate((e) => e === document.activeElement);
    const type = page.getByRole("combobox", { name: "Type" });
    // By keyboard: opened, closed with the focus where it was, opened again and chosen from.
    await type.focus();
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("ArrowDown");
      await page.getByRole("option", { name: "API key" }).waitFor();
      await holds(page, 1, "an open list");
      await page.keyboard.press("Escape");
      await holds(page, 0, "a closed list");
      assert.ok(await hasFocus(type), "the selector lost the focus");
    }
    await type.click();
    await page.getByRole("option", { name: "API key" }).click();
    await type.filter({ hasText: "API key" }).waitFor();
    await holds(page, 0, "a list that was chosen from");
    // A letter chooses from the closed list.
    await type.focus();
    await page.keyboard.press("a");
    await type.filter({ hasNotText: "API key" }).waitFor();
    // Without motion a closed list has no exit to wait for.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.keyboard.press("ArrowDown");
    await page.getByRole("option", { name: "API key" }).waitFor();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(50);
    assert.equal(await layers(page), 0, "a closed list stayed");
    await page.emulateMedia({ reducedMotion: null });

    const language = page.getByRole("button", { name: "Language" });
    await language.click();
    await page.getByRole("menuitemradio").first().waitFor();
    await holds(page, 1, "an open menu");
    await page.keyboard.press("Escape");
    await until(() => hasFocus(language), "the focus back on the menu's button");
    // The button's own tooltip shows while it has the focus or the pointer.
    await language.evaluate((e) => e.blur());
    await page.mouse.move(0, 0);
    await holds(page, 0, "a closed menu");

    await go(page, "#accounts?open=connect&connect=openai-compatibility");
    await dialog(page).getByRole("combobox", { name: "Provider" }).click();
    await page.getByRole("option", { name: "Codex", exact: true }).waitFor();
    await holds(page, 2, "a list open over a dialog");
    await page.keyboard.press("Escape");
    await holds(page, 1, "a dialog whose list is closed");
  },

  // To a password manager each such change is one more layer, though the count stays the same.
  async "no layer in the page changes what it is"({ open }) {
    const page = await open("accounts");
    await page.getByRole("combobox", { name: "Type" }).waitFor();
    await page.evaluate(() => {
      window.changed = [];
      new MutationObserver((changes) => {
        for (const { target } of changes) window.changed.push(target.outerHTML.slice(0, 120));
      }).observe(document, { attributes: true, attributeFilter: ["popover"], subtree: true });
    });
    for (const hash of ["#clients", "#models", "#activity", "#attention", "#accounts"]) {
      await go(page, hash);
      await page.waitForTimeout(300);
    }
    await page.getByRole("combobox", { name: "Type" }).click();
    await page.getByRole("option", { name: "API key" }).waitFor();
    await page.keyboard.press("Escape");
    await go(page, "#overview?open=settings&section=access");
    await dialog(page).getByRole("button", { name: "Set new key" }).click();
    const show = dialog(page).getByRole("button", { name: "Show key" }).first();
    assert.equal(await show.getAttribute("title"), "Show key");
    await show.hover();
    // Its wait is longer than the library's tooltips take to show.
    await holds(page, 2, "the settings and a key field with the pointer on its button");
    assert.deepEqual(await page.evaluate(() => window.changed), []);
  },

  async "a field is named once, and its button says which field"({ open, visit }) {
    // A name that holds its label twice, as "Key Key", "Password Optional Password" or
    // "Limit Limit: unit".
    const doubled = /(?:textbox|combobox|spinbutton) "([^"]+?) (?:[^"]*? )?\1(?=[":])/;
    const once = async (scope) => assert.doesNotMatch(await scope.ariaSnapshot(), doubled);
    const check = async (scope, field) => {
      await scope.getByRole("textbox", { name: field, exact: true }).waitFor();
      await scope.getByRole("button", { name: `Show key: ${field}`, exact: true }).waitFor();
      await once(scope);
    };
    const outside = await visit("overview");
    await check(outside.locator("body"), "Management key");

    const page = await open("accounts?provider=claude&type=key");
    await page.getByRole("link", { name: "team", exact: true }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const key = "Key 1 (leave empty to keep it)";
    await check(dialog(page), key);
    await dialog(page).getByRole("button", { name: `Test: ${key}`, exact: true }).waitFor();

    const requests = await open("overview?open=settings&section=requests");
    const toggle = { name: "Show password: Password", exact: true };
    await dialog(requests).getByRole("button", toggle).waitFor();
    await once(dialog(requests));

    const clients = await open("clients");
    await clients.getByRole("button", { name: "Add key", exact: true }).first().click();
    await dialog(clients).getByRole("group", { name: "Usage limit", exact: true }).waitFor();
    await once(dialog(clients));
  },

  async "a row's tooltip does not stay behind"({ open }) {
    const rows = await open("accounts");
    await rows.locator("a[data-row]").first().waitFor();
    const icons = rows.locator('[role=main] tbody button[aria-label*=": "]');
    const tooltip = rows.getByRole("tooltip").filter({ visible: true });
    // The filters' own popovers come with the cards.
    await rows.getByRole("combobox").first().waitFor();
    await holds(rows, 0, "the accounts");
    for (let i = 0; i < 8; i++) {
      await icons.nth(i).hover();
      await tooltip.first().waitFor();
      await rows.mouse.move(0, 0);
    }
    await holds(rows, 0, "the accounts after eight tooltips");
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
      .getByRole("button", { name: /^Renew token: / })
      .first()
      .evaluate((e) => e.click());
    const off = rows.locator('[role=main] tbody button[aria-label^="Delete: "][aria-disabled=true]');
    await off.nth(2).waitFor();
    await holds(rows, 0, "the accounts during a write");
    for (let i = 0; i < 3; i++) {
      await off.nth(i).hover();
      await tooltip.first().waitFor();
      await rows.mouse.move(0, 0);
    }
    await holds(rows, 0, "the accounts after the tooltips of disabled buttons");
  },

  async "a banner says that the server is gone, and leaves when it answers"({ open }) {
    const page = await open("overview", { prepare: (p) => p.clock.install() });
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
    await page.clock.fastForward(10_000);
    await banner.waitFor({ state: "detached", timeout: 5_000 });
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
        await redrawn(page);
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
    const withDetails = async ([hash, link, name]) => {
      const page = await open(hash);
      await page.locator(link).first().click();
      await page.getByRole("button", { name: "Close details" }).waitFor();
      await sweep(page, `${hash} with details`, name);
    };
    const live = async () => {
      const page = await open("activity?view=logs");
      await page.getByRole("button", { name: "Start" }).click();
      await sweep(page, "live requests");
    };
    await Promise.all([...details.map(withDetails), live()]);
  },

  async "on a computer no page and no details has a menu button"({ open }) {
    // The "⋯" buttons, by the names their menus go by.
    const menus = (page) =>
      page
        .getByRole("button", { name: /^(More actions|More batch actions|Actions for )/ })
        .count();
    const page = await open("accounts");
    // Each with its title and what only a row that has its data holds: a loading table has no
    // buttons yet, and the page before it has other rows.
    for (const [hash, title, real] of [
      ["accounts", "Accounts", "a[data-row]"],
      ["clients", "Client keys", "tbody button"],
      ["models", "Models", "a[data-model]"],
      ["models?tab=rules", "Models", 'tbody button[aria-label^="Remove"]'],
      ["activity", "Usage", "tbody a"],
      ["activity?view=logs&tab=app", "Logs", "a[data-log]"],
    ]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await go(page, `#${hash}`);
      await pageTitle(page, title).waitFor();
      await page.locator(`[role=main] ${real}`).first().waitFor();
      assert.equal(await menus(page), 0, hash);
      await page.setViewportSize({ width: 1024, height: 900 });
      await redrawn(page);
      assert.equal(await menus(page), 0, `${hash} at 1024 px`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const filter of ["", "?q=openrouter"]) {
      await go(page, `#accounts${filter}`);
      if (filter) await page.getByText("1 result", { exact: true }).first().waitFor();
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
