// The flows of flows-check.mjs on what a page does when a read, a write or a file fails, and two on
// reaching rows.
import assert from "node:assert/strict";
import { bar, card, firstOf, rowsOf } from "./flows-accounts.mjs";
import {
  accounts,
  answer,
  dashboard,
  dialog,
  many,
  refusal,
  rows,
  shows,
  until,
} from "./flows-kit.mjs";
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

/** Uploads files by name and text, past the page's own check of each. */
const upload = (page, files) =>
  page.locator('input[type="file"]').setInputFiles(
    Object.entries(files).map(([name, text]) => ({
      name,
      mimeType: "application/json",
      buffer: Buffer.from(text),
    })),
  );

/** Selects the first Claude account and presses Delete; the answer is still to be given. */
async function askDelete(page) {
  const { name, row } = await firstOf(card(page, "Claude"));
  await row.getByRole("checkbox").check();
  await bar(page).getByRole("button", { name: "Delete" }).click();
  await dialog(page).getByRole("button", { name: "Delete" }).waitFor();
  return { name, row };
}
const confirmDelete = (page) => dialog(page).getByRole("button", { name: "Delete" }).click();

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

  async "an upload names each file the server refused, in the page's words"({ open }) {
    const page = await open("accounts");
    await rowsOf(card(page, "Claude")).first().waitFor();
    // The page lets a list of accounts through, and the server takes one account a file.
    const list = '[{"type":"claude"}]';
    const why = "The server cannot read this account file (invalid auth file: not a JSON object";
    await upload(page, { "good.json": '{"type":"claude"}', "list.json": list });
    await shows(page, `1 file uploaded. 1 failed: list.json (${why}`);
    await upload(page, { "other.json": list });
    await shows(page, `0 files uploaded. 1 failed: other.json (${why}`);
    // The server gives only the first file's error when it takes none.
    await upload(page, { "one.json": list, "two.json": list });
    await shows(page, /^0 files uploaded\. 2 failed: one\.json \(.+\),? and two\.json\.?$/);
  },

  async "an account whose tokens are being renewed is not deleted, and the page says why"({ open }) {
    const page = await open("accounts");
    const { row } = await askDelete(page);
    const busy = refusal(409, "credential_busy", "credential refresh in progress; retry deletion");
    await page.route("**/admin/v0/credentials/batch", (route) => route.fulfill(busy), { times: 1 });
    await confirmDelete(page);
    await shows(page, "The server is updating this account. Try again.");
    // The account stays selected for the next try.
    assert.ok(await row.getByRole("checkbox").isChecked());
    await bar(page).getByRole("button", { name: "Delete" }).click();
    await confirmDelete(page);
    await row.waitFor({ state: "detached" });
  },

  async "an account that changed meanwhile is read again before it can be deleted"({ open }) {
    const page = await open("accounts");
    const { name, row } = await askDelete(page);
    const status = await page.evaluate(
      async ({ name, headers }) => {
        const { credentials } = await (await fetch("/admin/v0/credentials", { headers })).json();
        const { id, document_hash } = credentials.find((a) => a.email === name);
        const changed = await fetch(`/admin/v0/credentials/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { ...headers, "If-Match": `"${document_hash}"` },
          body: JSON.stringify({ note: "changed elsewhere" }),
        });
        return changed.status;
      },
      { name, headers: await dashboard(page) },
    );
    assert.equal(status, 200);
    await confirmDelete(page);
    await shows(page, "It was changed elsewhere meanwhile. Check it and try again.");
    assert.equal(await row.count(), 1);
    // The refusal read the account again, so the next press means it as it is.
    await bar(page).getByRole("button", { name: "Delete" }).click();
    await confirmDelete(page);
    await row.waitFor({ state: "detached" });
  },

  async "a Devin account's models are listed under its own filter entry"({ open }) {
    const page = await open("models", {
      prepare: (p) =>
        accounts(p, (list) => [...list, ...many(list, 1, () => ({ provider: "devin" }))]),
    });
    await page.getByRole("button", { name: /^Provider / }).click();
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
