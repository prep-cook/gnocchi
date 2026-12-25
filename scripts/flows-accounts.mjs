// The flows of flows-check.mjs on the accounts page: providers, one provider's accounts, the
// details of one, and the writes on rows.
import assert from "node:assert/strict";
import { dialog, hold, rows, shows, until, writes } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";

const email = async (row) => (await row.getByRole("link").first().innerText()).trim();
const actionsOf = (row) => row.getByRole("button", { name: /^Actions for / });

const thousand = async ({ open }) => {
  const page = await open("accounts?provider=codex");
  await rows(page).first().waitFor();
  const drawn = () => rows(page).count();
  assert.ok((await drawn()) < 100, `${await drawn()} rows drawn at the top`);
  const first = await email(rows(page).first());
  await page.mouse.move(700, 500);
  await until(
    async () => {
      await page.mouse.wheel(0, 4000);
      return !(await page.getByRole("link", { name: first, exact: true }).isVisible());
    },
    "the first account to scroll away",
    10_000,
  );
  assert.ok((await drawn()) < 100, `${await drawn()} rows drawn further down`);
};
thousand.mock = ["--accounts", "1000"];

export const accountFlows = {
  async "from a provider's card to its accounts, one account's details and back"({ open }) {
    const page = await open("accounts");
    // The card's link is drawn over by the card, which takes the click.
    await page.getByRole("link", { name: /^Claude: / }).waitFor();
    await page.getByRole("heading", { level: 4, name: "Claude", exact: true }).click();
    await pageTitle(page, "Claude").waitFor();
    assert.equal(new URL(page.url()).hash, "#accounts?provider=claude");
    const name = await email(rows(page).first());
    await rows(page).first().getByRole("link", { name }).click();
    await page.getByRole("heading", { level: 3, name }).waitFor();
    await page.getByRole("switch", { name: "Enable" }).waitFor();
    await page.getByRole("button", { name: "Close details" }).click();
    await page.getByRole("heading", { level: 3, name }).waitFor({ state: "detached" });
    assert.equal(new URL(page.url()).hash, "#accounts?provider=claude");
    await page.getByRole("link", { name: "Back to accounts" }).click();
    await pageTitle(page, "Accounts").waitFor();
    await page.getByRole("link", { name: /^Codex: / }).waitFor();
  },

  async "search and sort, then several accounts switched off by one request"({ open }) {
    const page = await open("accounts?provider=codex");
    await rows(page).first().waitFor();
    const all = await rows(page).count();
    const name = await email(rows(page).nth(2));
    const search = page.getByRole("textbox", { name: "Search accounts" });
    await search.fill(name);
    await until(async () => (await rows(page).count()) === 1, "one row found");
    await search.fill("");
    await until(async () => (await rows(page).count()) === all, "every row back");

    const requests = async () =>
      (await rows(page).locator("td:nth-child(5)").allInnerTexts()).map((text) =>
        Number(text.replaceAll(",", "")),
      );
    const sorted = (list, way) => list.every((n, i) => !i || way * (n - list[i - 1]) >= 0);
    const sortButton = page.getByRole("columnheader", { name: /^Requests/ }).getByRole("button");
    await sortButton.click();
    await until(async () => {
      const list = await requests();
      return sorted(list, 1) || sorted(list, -1);
    }, "rows in the order of their requests");

    const picked = [];
    for (const i of [0, 1, 2]) {
      const row = rows(page).filter({ hasText: "Ready" }).nth(i);
      picked.push(await email(row));
    }
    for (const who of picked)
      await page.getByRole("checkbox", { name: `Select ${who}`, exact: true }).check();
    await page.getByText("3 selected").first().waitFor();
    const sent = writes(page);
    await page
      .getByRole("toolbar", { name: "Actions on the selected accounts" })
      .getByRole("button", { name: "Disable" })
      .click();
    for (const who of picked)
      await rows(page).filter({ hasText: who }).filter({ hasNotText: "Ready" }).waitFor();
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
    for (const who of picked) assert.ok(sent[0].body.includes(who), `${who} not in the request`);
  },

  async "two searches ticked one after the other are deleted together, by one question"({ open }) {
    const page = await open("accounts?provider=codex");
    await rows(page).nth(1).waitFor();
    const total = await rows(page).count();
    const names = [await email(rows(page).nth(0)), await email(rows(page).nth(1))];
    const search = page.getByRole("textbox", { name: "Search accounts" });
    const all = page.getByRole("checkbox", { name: "Select all rows" });
    const find = async (text, count) => {
      await search.fill(text);
      await until(async () => (await rows(page).count()) === count, `${count} rows for "${text}"`);
    };
    await find(names[0], 1);
    await all.check();
    await shows(page, "1 selected");
    await find(names[1], 1);
    assert.equal(await all.isChecked(), false, "ticked for an account that is not shown");
    await shows(page, "1 selected, 1 not shown");
    await all.check();
    await shows(page, "2 selected, 1 not shown");
    await all.uncheck();
    await shows(page, "1 selected, 1 not shown");
    await all.check();
    await page
      .getByRole("toolbar", { name: "Actions on the selected accounts" })
      .getByRole("button", { name: "More batch actions" })
      .click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const question = dialog(page);
    await question.getByRole("heading", { name: "Delete 2 accounts?" }).waitFor();
    const text = await question.innerText();
    for (const name of names) assert.ok(text.includes(name), `${name} not in "${text}"`);
    assert.ok(text.includes("1 account is not shown in the list."), text);
    await question.getByRole("button", { name: "Cancel" }).click();
    await find("", total);
    await page.getByText("2 selected", { exact: true }).first().waitFor();
  },

  async "the state filter is in the address, and an empty result clears it with the search"({
    open,
  }) {
    const page = await open("accounts?provider=claude");
    await rows(page).first().waitFor();
    const total = await rows(page).count();
    const off = await rows(page).filter({ hasText: "Disabled" }).count();
    const filter = page.getByRole("combobox", { name: "Status" });
    await filter.click();
    await page.getByRole("option", { name: "Disabled" }).click();
    await until(async () => (await rows(page).count()) === off, "the disabled accounts alone");
    const hash = () => new URL(page.url()).hash;
    assert.equal(hash(), "#accounts?provider=claude&state=off");
    // The details and the way back keep it.
    await rows(page).first().getByRole("link").first().click();
    await page.getByRole("button", { name: "Close details" }).click();
    await until(async () => hash() === "#accounts?provider=claude&state=off", "the filter kept");
    await page.getByRole("textbox", { name: "Search accounts" }).fill("no such account");
    await shows(page, "No accounts match");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await until(async () => (await rows(page).count()) === total, "every account back");
    assert.equal(hash(), "#accounts?provider=claude");
  },

  async "enabling an account shows busy on its row only and sends one request"({ open }) {
    const page = await open("accounts?provider=claude");
    const off = rows(page).filter({ hasText: "Disabled" }).first();
    const name = await email(off);
    const row = rows(page).filter({ hasText: name });
    const sent = writes(page);
    const release = await hold(page, "/admin/v0/credentials**");
    await actionsOf(row).click();
    await page.getByRole("menuitem", { name: "Enable" }).click();
    const busy = rows(page).locator('[aria-label="Enable"]');
    await row.locator('[aria-label="Enable"]').waitFor();
    assert.equal(await busy.count(), 1);
    // Its menu says nothing else can be started meanwhile: asking again sends nothing.
    await actionsOf(row).click();
    await page.getByRole("menuitem", { name: "Enable" }).click({ force: true });
    await page.keyboard.press("Escape");
    release();
    await row.filter({ hasText: "Ready" }).waitFor();
    await busy.waitFor({ state: "detached" });
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
  },

  async "a note being typed survives the phone width and back, and saves once"({ open }) {
    const page = await open("accounts?provider=claude");
    const name = await email(rows(page).first());
    await rows(page).first().getByRole("link", { name }).click();
    const note = page.getByRole("textbox", { name: "Note" });
    await note.fill("kept across widths");
    for (const size of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(size);
      if (size.width < 500)
        await page.getByRole("dialog", { name: `Details of ${name}` }).waitFor();
      else await page.getByRole("button", { name: "Close details" }).waitFor();
      await until(
        async () => (await note.isVisible()) && (await note.inputValue()) === "kept across widths",
        `the note at ${size.width} px`,
      );
    }
    const sent = writes(page);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true, disabled: true }).waitFor();
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
    assert.ok(sent[0].body.includes("kept across widths"), sent[0].body);
    assert.equal(await note.inputValue(), "kept across widths");
  },

  async "deleting an account asks first"({ open }) {
    const page = await open("accounts?provider=claude");
    await rows(page).first().waitFor();
    const all = await rows(page).count();
    const name = await email(rows(page).first());
    const row = rows(page).filter({ hasText: name });
    const sent = writes(page);
    const ask = async () => {
      await actionsOf(row).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await dialog(page).getByRole("heading", { name: "Delete 1 account?" }).waitFor();
    };
    await ask();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.deepEqual(sent, []);
    assert.equal(await rows(page).count(), all);
    await ask();
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    await row.waitFor({ state: "detached" });
    assert.equal(await rows(page).count(), all - 1);
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
  },

  "1000 accounts draw fewer than 100 rows": thousand,
};
