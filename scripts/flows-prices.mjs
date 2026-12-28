// The flows of flows-check.mjs that set what models cost: a price of the operator's own, a key
// group's multiplier, and the price list in Settings.
import assert from "node:assert/strict";
import { answer, configure, dialog, rows, shows, writes } from "./flows-kit.mjs";

const gone = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });
const field = (page, name) => dialog(page).getByRole("spinbutton", { name, exact: true });
const save = (page) => dialog(page).getByRole("button", { name: "Save price" }).click();

/** The row of `model`, found by the search. */
async function find(page, model) {
  await rows(page).first().waitFor();
  await page.getByRole("textbox", { name: "Search models" }).fill(model);
  return rows(page).filter({ hasText: model }).filter({ hasText: "Claude" }).first();
}

/** What the last write stored at `model-prices`, or undefined where it took that out. */
const stored = (sent) => {
  const { ops } = JSON.parse(sent.findLast((w) => w.line.endsWith("/config/apply")).body);
  return ops.find((op) => op.path?.includes("model-prices"))?.value;
};

export const priceFlows = {
  async "an own price is set, read back and removed"({ open }) {
    const page = await open("models");
    const row = await find(page, "claude-haiku-4-5");
    await row.getByText("$1 / $5", { exact: true }).waitFor();
    const sent = writes(page);
    const edit = () => row.getByRole("button", { name: "Set price: claude-haiku-4-5" }).click();
    await edit();
    assert.equal(await field(page, "Input").getAttribute("placeholder"), "1");
    await field(page, "Input").fill("0");
    await field(page, "Output").fill("2.5");
    await save(page);
    await gone(page);
    // 0 is a price, and an empty field is left to the list.
    const own = { match: "claude-haiku-4-5", input: 0, output: 2.5 };
    assert.deepEqual(stored(sent).at(-1), own);
    await row.getByText("$0 / $2.50", { exact: true }).waitFor();
    await row.getByText("Custom", { exact: true }).waitFor();

    await edit();
    assert.equal(await field(page, "Input").inputValue(), "0");
    assert.equal(await field(page, "Output").inputValue(), "2.5");
    assert.equal(await field(page, "Cache read").inputValue(), "");
    assert.equal(await field(page, "Cache read").getAttribute("placeholder"), "0.1");
    // Saved as it is, it is not written again.
    const before = sent.length;
    await save(page);
    await gone(page);
    assert.equal(sent.length, before);

    await edit();
    await dialog(page).getByRole("button", { name: "Use the list price" }).click();
    await gone(page);
    assert.equal(
      stored(sent)?.some((entry) => entry.match === "claude-haiku-4-5"),
      false,
    );
    await row.getByText("$1 / $5", { exact: true }).waitFor();
  },

  async "a price needs an amount, and one for a pattern reaches every model it names"({ open }) {
    const page = await open("models");
    const row = await find(page, "claude-haiku-4-5");
    await row.getByRole("button", { name: "Set price: claude-haiku-4-5" }).click();
    const sent = writes(page);
    await save(page);
    await shows(dialog(page), "Enter a price.");
    await field(page, "Input").fill("-1");
    await save(page);
    await shows(dialog(page), "Enter 0 or more.");
    assert.deepEqual(sent, []);
    await dialog(page).getByRole("combobox", { name: "Model" }).fill("claude-haiku-*");
    await field(page, "Input").fill("4");
    await field(page, "Output").fill("8");
    await field(page, "Output").press("Enter");
    await gone(page);
    assert.equal(stored(sent).filter((entry) => entry.match === "claude-haiku-*").length, 1);
    await row.getByText("$4 / $8", { exact: true }).waitFor();
  },

  async "a group's multiplier changes the prices of its models"({ open }) {
    const page = await open("accounts?provider=codex");
    await page.getByRole("button", { name: "Edit: relay", exact: true }).click();
    const multiplier = field(page, "Multiplier");
    await multiplier.waitFor();
    assert.equal(await multiplier.inputValue(), "0.3");
    await multiplier.fill("2000");
    await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
    await shows(dialog(page), "Enter a number from 0 to 1,000.");
    await multiplier.fill("0.5");
    await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
    await gone(page);
    await page.goto(page.url().replace(/#.*/, "#models?q=gpt-5-codex"));
    const row = rows(page).filter({ hasText: "gpt-5-codex" }).first();
    await row.getByRole("link").click();
    await shows(page, "relay · ×0.5");
    await shows(page, "$0.625");
  },

  async "a price that changed since the dialog opened is not written over unseen"({ open }) {
    const page = await open("models");
    const row = await find(page, "claude-haiku-4-5");
    await row.getByRole("button", { name: "Set price: claude-haiku-4-5" }).click();
    await field(page, "Input").fill("7");
    const theirs = [{ match: "claude-haiku-4-5", output: 9 }];
    await configure(page, [{ op: "set", path: "model-prices", value: theirs }]);
    // Back at the tab after a minute, the page reads the new price under the open dialog.
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/config/effective")),
      page.evaluate(() => {
        const now = Date.now;
        Date.now = () => now() + 60_000;
        window.dispatchEvent(new Event("visibilitychange"));
      }),
    ]);
    await save(page);
    await shows(page, /changed on the server/i);
    assert.equal(await field(page, "Input").inputValue(), "7");
    // Saved again, it goes over what the server holds now.
    const sent = writes(page);
    await save(page);
    await gone(page);
    assert.deepEqual(stored(sent), [{ match: "claude-haiku-4-5", input: 7 }]);
  },

  async "a served model that no catalog defines has a row, and its price can be set"({ open }) {
    const page = await open("models?q=relay-private");
    const row = rows(page).filter({ hasText: "relay-private" }).filter({ hasText: "Codex" });
    await row.getByText("No price", { exact: true }).waitFor();
    await row.getByRole("button", { name: "Set price: relay-private" }).click();
    await field(page, "Input").fill("4");
    // Nothing names a cache price, so it is the input's.
    await field(page, "Output").fill("8");
    assert.equal(await field(page, "Cache write").getAttribute("placeholder"), "4");
    await save(page);
    await gone(page);
    await row.getByText("$1.20 / $2.40", { exact: true }).waitFor();
  },

  async "a price list that could not be updated says why, and which one is in use"({ open }) {
    // The first answer after the write still holds the list from before it.
    let before;
    let isSaved = false;
    let late = 0;
    const page = await open("overview?open=settings&section=logs", {
      prepare: (p) =>
        answer(p, "/admin/v0/model-prices", (body) => {
          if (!isSaved) before = body.list;
          return isSaved && late++ === 0 ? { ...body, list: before } : body;
        }),
    });
    await shows(page, /^List of Dec 20, 2026, updated/);
    const source = dialog(page).getByRole("textbox", { name: "Price list source" });
    await source.fill("https://down.example.invalid/prices.json");
    await page.getByRole("button", { name: "Save changes" }).click();
    isSaved = true;
    await dialog(page).getByRole("button", { name: "Save 1 change" }).click();
    await shows(page, /^Update failed: connection timed out · List of Dec 20, 2026, updated/);
    assert.ok(late > 1);
    // Opened again, the section reads the list again, however fresh the last answer is.
    const show = (section) =>
      page.goto(page.url().replace(/#.*/, `#overview?open=settings&section=${section}`));
    await show("routing");
    await source.waitFor({ state: "detached" });
    const reread = page.waitForResponse((r) => r.url().endsWith("/admin/v0/model-prices"));
    await show("logs");
    await reread;
  },
};
