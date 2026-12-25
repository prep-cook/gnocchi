// The flows of flows-check.mjs in the Settings dialog: search, review and save, the question about
// unsaved changes and a write someone else got in first.
import assert from "node:assert/strict";
import { configure, dialog, shows } from "./flows-kit.mjs";

const requestLog = (page) =>
  page.evaluate(async () => {
    const headers = { "X-Ck-Dashboard": "1" };
    const config = await (await fetch("/admin/v0/config/effective", { headers })).json();
    return (config.config ?? config).observability?.logs?.["request-log"] === true;
  });

/** The dialog, with the request log switched on and not saved. */
async function change(page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await dialog(page).getByRole("textbox", { name: "Search settings" }).fill("request log");
  await dialog(page).getByRole("heading", { name: "Search results" }).waitFor();
  await dialog(page).getByRole("switch", { name: "Request log" }).check();
  await shows(page, "1 unsaved change");
}

async function save(page) {
  await page.getByRole("button", { name: "Save changes" }).click();
  await dialog(page).getByRole("heading", { name: "Review changes" }).waitFor();
  await dialog(page)
    .getByText(/request-log: true/)
    .waitFor();
  await dialog(page).getByRole("button", { name: "Save 1 change" }).click();
}

export const settingsFlows = {
  async "a setting is found, changed, reviewed and saved"({ open }) {
    const page = await open("overview");
    await change(page);
    assert.equal(await requestLog(page), false);
    await save(page);
    await shows(page, "Settings saved.");
    assert.equal(await requestLog(page), true);
    await page.getByRole("button", { name: "Save changes" }).waitFor({ state: "detached" });
  },

  async "closing Settings with a change asks before it is dropped"({ open }) {
    const page = await open("overview");
    await change(page);
    await page.keyboard.press("Escape");
    const question = page.getByRole("alertdialog", { name: "Discard unsaved changes?" });
    await question.getByRole("button", { name: "Keep editing" }).click();
    await question.waitFor({ state: "hidden" });
    await shows(page, "1 unsaved change");
    await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
    await question.getByRole("button", { name: "Discard changes" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.equal(await requestLog(page), false);
    await page.getByRole("button", { name: "Settings" }).click();
    await dialog(page).getByRole("heading", { name: "Routing" }).waitFor();
    assert.equal(await page.getByText("1 unsaved change").count(), 0);
  },

  async "a write someone else got in first is refused and said"({ open }) {
    const page = await open("overview");
    await change(page);
    // Someone else writes the same setting while the page holds its copy.
    await configure(page, [{ op: "set", path: "observability/logs/request-log", value: false }]);
    await save(page);
    await page
      .getByText(/changed on the server/i)
      .first()
      .waitFor();
    assert.equal(await requestLog(page), false);
    // The review stays, against the server's value now, and saving again goes through.
    await dialog(page)
      .getByText(/request-log: false/)
      .waitFor();
    await dialog(page).getByRole("button", { name: "Save 1 change" }).click();
    await shows(page, "Settings saved.");
    assert.equal(await requestLog(page), true);
  },
};
