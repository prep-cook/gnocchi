// The flows of flows-check.mjs on what a page does when a read or a file fails, and two on reaching
// rows.
import assert from "node:assert/strict";
import { card, rowsOf } from "./flows-accounts.mjs";
import { accounts, answer, many, refusal, rows, shows, until } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";

const failTraffic = (page) =>
  page.route("**/admin/v0/usage/upstream-keys", (route) =>
    route.fulfill(refusal(500, "internal_error", "flow")),
  );

const focused = (locator) => locator.evaluate((e) => e === document.activeElement);

/** As if the page had just had its one reload for a missing file, so that none follows. */
const noReload = () => sessionStorage.setItem("cooker.reloadedForBuild", String(Date.now()));

const noChinese = (page) => page.route("**/zh-TW*.js", (route) => route.abort());

const showMore = async ({ open }) => {
  const page = await open("accounts");
  const claude = card(page, "Claude");
  await rowsOf(claude).first().waitFor();
  const more = claude.getByRole("button", { name: /^Show 50 more of / });
  await more.focus();
  await page.keyboard.press("Enter");
  const first = rowsOf(claude).nth(10).locator("a[data-row]");
  await until(() => focused(first), "the first new row focused");
  // A click moves no focus to a row.
  await more.click();
  await until(async () => (await rowsOf(claude).count()) === 110, "50 more rows");
  assert.equal(await page.evaluate(() => document.activeElement?.matches("a[data-row]")), false);
};
showMore.mock = ["--accounts", "1000"];

export const faultFlows = {
  async "with the traffic unread, what needs handling is listed without a count"({ open }) {
    const page = await open("attention", { prepare: failTraffic });
    await shows(page, "Could not load traffic by key");
    await page.locator("[role=main] li").filter({ hasText: "openrouter" }).waitFor();
    const nav = page.getByRole("navigation", { name: "Side navigation" });
    await nav.getByRole("link", { name: "Needs handling", exact: true }).waitFor();
  },

  async "with the traffic unread, an empty list is no all-clear"({ open }) {
    const page = await open("attention", {
      prepare: async (p) => {
        await failTraffic(p);
        await accounts(p, () => []);
        await answer(p, "/admin/v0/config/effective", (config) => ({ ...config, "api-keys": {} }));
      },
    });
    await shows(page, "Could not load traffic by key");
    await page.waitForLoadState("networkidle");
    assert.equal(await page.getByText("Nothing needs handling").count(), 0);
  },

  async "error logs stay listed when a refresh fails"({ open }) {
    const page = await open("activity?view=logs&tab=errors", { prepare: (p) => p.clock.install() });
    await rows(page).first().getByText(/\.log$/).waitFor();
    await page.route("**/admin/v0/logs/errors", (route) =>
      route.fulfill(refusal(500, "internal_error", "flow")),
    );
    // Past the time a read stays fresh, so that choosing the tab again reads again.
    await page.clock.fastForward(31_000);
    await page.getByRole("button", { name: "Application log" }).click();
    await page.getByRole("columnheader", { name: "Level" }).waitFor();
    await page.getByRole("button", { name: "Error logs" }).click();
    await shows(page, "Could not load error logs");
    assert.ok(await rows(page).count());
  },

  async "the sign-in page stops calling the server reachable once the browser is offline"({ visit }) {
    const page = await visit("overview");
    await shows(page, / is reachable$/);
    await page.context().setOffline(true);
    // The probe asks every 10 s.
    await page.getByText(/ is not reachable$/).waitFor({ timeout: 15_000 });
  },

  "Show more by keyboard focuses the first new row, and a click focuses none": showMore,

  async "a Devin account's models are listed under its own filter entry"({ open }) {
    const page = await open("models", {
      prepare: (p) =>
        accounts(p, (list) => [...list, ...many(list, 1, () => ({ provider: "devin" }))]),
    });
    await page.getByRole("combobox", { name: "Provider" }).click();
    await page.getByRole("option", { name: "Devin", exact: true }).click();
    await page.locator('a[data-model="devin/devin-swe-1"]').waitFor();
  },

  async "a language file that cannot be loaded leaves the dashboard in English"({ visit }) {
    const page = await visit("overview", {
      prepare: async (p) => {
        await p.addInitScript(() => localStorage.setItem("cooker-locale", "zh-TW"));
        await p.addInitScript(noReload);
        await noChinese(p);
      },
    });
    await page.getByRole("textbox", { name: /Management key/ }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  },

  async "a switch to a language that cannot be loaded is said, and changes nothing"({ open }) {
    const page = await open("overview");
    await noChinese(page);
    let loads = 0;
    page.on("load", () => (loads += 1));
    await page.getByRole("button", { name: "Language", exact: true }).click();
    await page.getByText("繁體中文", { exact: true }).click();
    await shows(page, "Could not load 繁體中文");
    await pageTitle(page, "Overview").waitFor();
    const kept = () => `${document.documentElement.lang} ${localStorage.getItem("cooker-locale")}`;
    assert.equal(await page.evaluate(kept), "en null");
    assert.equal(loads, 0, "the page was reloaded");
  },
};
