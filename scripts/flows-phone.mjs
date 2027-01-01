// The flows of flows-check.mjs on a phone: the drawer, details as a sheet and one wizard.
import assert from "node:assert/strict";
import { accountRows, card, email, keyRow, rowsOf } from "./flows-accounts.mjs";
import { dialog, shows, until, writes } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";

const phone = { phone: true };

/** `box` spans the phone and ends at its foot. */
function isSheet(box) {
  assert.ok(box.width >= 386, `${box.width} px wide`);
  assert.ok(Math.abs(box.y + box.height - 844) <= 1, `ends at ${box.y + box.height}`);
  assert.ok(box.y > 0, `starts at ${box.y}`);
}

export const phoneFlows = {
  async "phone: the drawer leads to a page and leaves the focus on its title"({ open }) {
    const page = await open("overview", phone);
    for (const name of ["Client keys", "Accounts", "Usage"]) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await dialog(page).getByRole("link", { name, exact: true }).click();
      await page.locator("dialog[open]").waitFor({ state: "detached" });
      await pageTitle(page, name).waitFor();
      // Long enough for the drawer to have handed its focus back.
      await page.waitForTimeout(500);
      const focused = await page.evaluate(() => {
        const at = document.activeElement;
        return `${at.tagName} ${at.getAttribute("aria-label") ?? at.textContent.slice(0, 40)}`;
      });
      assert.equal(focused, `H2 ${name}`, `focus after "${name}" from the drawer`);
    }
  },

  async "narrow window: Overview holds its lists in the page and opens nothing"({ open }) {
    const narrow = (p) => p.setViewportSize({ width: 900, height: 900 });
    const page = await open("overview", { prepare: narrow });
    const lists = page.locator("[role=main]").getByRole("heading", { name: "Back soon" });
    await lists.waitFor();
    // Long enough for the lists to have loaded and for a sheet to have come.
    await page.waitForTimeout(1000);
    assert.equal(await lists.count(), 1);
    assert.equal(await page.locator("dialog[open]").count(), 0);
  },

  async "phone: an account's details open as a sheet"({ open }) {
    const page = await open("accounts", phone);
    // A key group with failures can stand first.
    const row = rowsOf(card(page, "Claude")).filter({ hasText: "@" }).first();
    const name = await email(row);
    await row.getByRole("link", { name }).click();
    const sheet = page.getByRole("dialog", { name: `Details of ${name}` });
    await sheet.getByRole("switch", { name: "Enable" }).waitFor();
    // The sheet slides in.
    await page.waitForTimeout(600);
    // The dialog covers the screen; the sheet is the named group inside it.
    isSheet(await sheet.getByRole("group", { name: `Details of ${name}` }).boundingBox());
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).hash, "#accounts");
  },

  async "phone: several accounts are selected from the page menu and switched off"({ open }) {
    const page = await open("accounts", phone);
    const claude = card(page, "Claude");
    await rowsOf(claude).first().waitFor();
    const boxes = page.locator("[role=main]").getByRole("checkbox");
    assert.equal(await boxes.count(), 0);
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Select several" }).click();
    const picked = [];
    for (const name of ["Claude", "Codex"]) {
      const row = accountRows(card(page, name)).filter({ hasText: "Ready" });
      const who = await email(row.first());
      await rowsOf(card(page, name)).getByRole("checkbox", { name: who }).check();
      picked.push({ name: who, row: rowsOf(card(page, name)).filter({ hasText: who }) });
    }
    const team = keyRow(card(page, "Claude"), "team");
    await team.getByRole("checkbox", { name: "team" }).check();
    picked.push({ name: "team", row: team });
    await shows(page, "2 accounts and 1 key group selected");
    assert.equal(await page.locator("[role=main]").getByRole("switch").count(), 0);
    const bar = page.getByRole("toolbar", { name: "Actions on the selection" });
    const box = await bar.boundingBox();
    assert.ok(box.x >= 16 && box.x + box.width <= 374, `the bar spans ${box.x} to ${box.width}`);
    const sent = writes(page);
    await bar.getByRole("button", { name: "Disable" }).click();
    for (const { row } of picked) await row.filter({ hasText: "Disabled" }).waitFor();
    // One batch for the accounts and one config write for the key group.
    const lines = sent.map((w) => w.line).filter((l) => !l.includes("/restore"));
    assert.equal(lines.length, 2, lines.join(", "));
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await until(async () => (await boxes.count()) === 0, "no checkbox after Done");
    await page.getByRole("button", { name: "Add account" }).waitFor();
  },

  async "phone: selecting several ends when the selected accounts are deleted"({ open }) {
    const first = await open("accounts", phone);
    const name = await email(rowsOf(card(first, "Claude")).filter({ hasText: "@" }).first());
    const page = await open(`accounts?q=${encodeURIComponent(name)}`, phone);
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Select several" }).click();
    await rowsOf(card(page, "Claude")).getByRole("checkbox").check();
    await page.getByRole("button", { name: "More batch actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Delete" }).focus();
    await page.keyboard.press("Enter");
    await card(page, "Claude").waitFor({ state: "detached" });
    const add = page.getByRole("button", { name: "Add account" });
    await until(() => add.evaluate((e) => e === document.activeElement), "Add account focused");
    assert.equal(await page.getByRole("button", { name: "Done", exact: true }).count(), 0);
  },

  async "phone: Search in the drawer finds a setting and opens it at its field"({ open }) {
    const page = await open("overview", phone);
    await page.getByRole("button", { name: "Open navigation" }).click();
    await dialog(page).getByRole("button", { name: "Search", exact: true }).click();
    const palette = page.getByRole("dialog", { name: "Go to page" });
    await palette.locator("input").first().fill("request log");
    await palette.getByRole("option", { name: "Request log" }).click();
    const field = dialog(page).getByRole("switch", { name: "Request log" });
    await field.waitFor();
    await until(
      () => field.evaluate((element) => element === document.activeElement),
      "the focus on the setting",
    );
    const { hash } = new URL(page.url());
    assert.match(hash, /open=settings&section=logs&setting=/);
  },

  async "phone: the cost table fits, with rows of one height"({ open }) {
    const page = await open("activity?tab=cost", phone);
    const rows = page.getByRole("table").last().locator("tbody tr");
    await rows.filter({ hasText: "Kimi" }).getByText("No price", { exact: true }).waitFor();
    await rows.filter({ hasText: "OpenRouter" }).getByText("Partly without price").waitFor();
    const heights = await rows.evaluateAll((all) =>
      all.slice(0, -1).map((row) => Math.round(row.getBoundingClientRect().height)),
    );
    assert.equal(new Set(heights).size, 1, heights.join(" "));
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "the page scrolls sideways",
    );
  },

  async "phone: the tool wizard runs to its end inside the screen"({ open }) {
    const page = await open("clients", phone);
    await page.getByRole("button", { name: /^Actions for/ }).first().click();
    await page.getByRole("menuitem", { name: "Set up a tool" }).click();
    for (const step of ["Continue", "Continue", "Done"]) {
      const button = dialog(page).getByRole("button", { name: step });
      await button.waitFor();
      if (step === "Done") await shows(page, "Connection works");
      const box = await button.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 390, `${step} at ${box.x}`);
      assert.ok(box.y + box.height <= 844, `${step} ends at ${box.y + box.height}`);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "the page scrolls sideways",
      );
      await button.click();
    }
    await page.locator("dialog[open]").waitFor({ state: "detached" });
  },
};
