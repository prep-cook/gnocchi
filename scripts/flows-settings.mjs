// The flows of flows-check.mjs in the Settings dialog: search, review and save, the question about
// unsaved changes and a write someone else got in first.
import assert from "node:assert/strict";
import { configure, dialog, shows, until } from "./flows-kit.mjs";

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

  async "a toast is read out in the open dialog, and dismissing it leaves the one before"({ open }) {
    const page = await open("overview");
    await change(page);
    await page.evaluate(() => {
      window.spoken = [];
      new MutationObserver((changes) => {
        for (const { target } of changes)
          if (target.parentElement?.closest("dialog[open]") && target.matches?.("[aria-live]"))
            window.spoken.push(target.textContent);
      }).observe(document.body, { childList: true, subtree: true });
    });
    // Someone else writes the same setting while the page holds its copy.
    const refused = async (value) => {
      await configure(page, [{ op: "set", path: "observability/logs/request-log", value }]);
      const write = page.waitForResponse((r) => r.status() >= 400);
      await page.getByRole("button", { name: "Save 1 change" }).click();
      await write;
    };
    await page.getByRole("button", { name: "Save changes" }).click();
    await refused(false);
    const toast = page.getByRole("region", { name: /toast|notification/i });
    await toast.getByText(/changed on the server/i).waitFor();
    await until(
      () => page.evaluate(() => window.spoken.some((text) => /changed on the server/i.test(text))),
      "the toast read out in the dialog",
    );
    await refused(true);
    await until(
      () => page.evaluate(() => window.spoken.filter(Boolean).length > 1),
      "the second toast",
    );
    await toast.getByRole("button", { name: "Dismiss notification" }).click();
    // Longer than the region waits before it leaves the top layer.
    await page.waitForTimeout(1500);
    assert.ok(await toast.getByText(/changed on the server/i).isVisible());
    assert.ok(await toast.evaluate((e) => e.matches(":popover-open")), "the toast is behind the dialog");
  },
};
