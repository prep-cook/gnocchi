// The flows of flows-check.mjs on the accounts page: the providers' cards, the details of a row, the
// selection and the writes on rows.
import assert from "node:assert/strict";
import { accounts, dialog, hold, many, refusal, shows, until, writes } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";

/** A provider's card, its rows and the rows that are accounts, not key groups. */
export const card = (page, name) =>
  page.locator("[role=main]").getByRole("group", { name, exact: true });
export const rowsOf = (scope) => scope.locator("tbody tr");
export const accountRows = (scope) =>
  // A key group's row is named `family:id`, which no account of the mock is.
  rowsOf(scope).filter({ has: scope.page().locator('a[data-row]:not([data-row*=":"])') });
// Not innerText: a row the browser has not painted yet has none.
export const email = async (row) =>
  (await row.getByRole("link").first().textContent()).trim();
/** The row of the key group `name` in a card. */
export const keyRow = (scope, name) =>
  rowsOf(scope).filter({ has: scope.page().getByRole("link", { name, exact: true }) });
// A row's buttons are named "Delete: name".
const actionOf = (row, action) => row.getByRole("button", { name: new RegExp(`^${action}: `) });
export const bar = (page) => page.getByRole("toolbar", { name: "Actions on the selection" });
const hashOf = (page) => new URL(page.url()).hash;
/** Waits for the rows of every card: those below the window follow the first paint. */
const allDrawn = (page) =>
  until(
    () =>
      page.evaluate(() => {
        const tables = [...document.querySelectorAll("[role=main] table[aria-rowcount]")];
        // By the names' links: a table without rows yet draws an empty row of its own.
        const isDrawn = (t) =>
          t.querySelectorAll("tbody a[data-row]").length >= Math.min(10, t.ariaRowCount - 1);
        return tables.length > 0 && tables.every(isDrawn);
      }),
    "the rows of every card",
  );
/** The name of the first account of a card, and its row, however a poll or a write moves it. */
export async function firstOf(scope, text) {
  const found = accountRows(scope);
  const name = await email(text ? found.filter({ hasText: text }).first() : found.first());
  return { name, row: rowsOf(scope).filter({ hasText: name }) };
}

const thousand = async ({ open }) => {
  const page = await open("accounts");
  const claude = card(page, "Claude");
  await rowsOf(claude).first().waitFor();
  assert.equal(await rowsOf(claude).count(), 10);
  await allDrawn(page);
  const drawn = await page.locator("[role=main] tbody tr").count();
  assert.ok(drawn < 100, `${drawn} rows drawn`);
  await claude.getByRole("button", { name: /^Show 50 more of / }).click();
  await until(async () => (await rowsOf(claude).count()) === 60, "50 more rows");
  // The header's checkbox takes the rows the card has not drawn too.
  await claude.getByRole("checkbox", { name: "Select all rows" }).check();
  const counted = await claude.getByText(/^\d+ \/ \d+ usable$/).innerText();
  // The card counts its one key group with the accounts.
  const total = Number(counted.match(/\/ (\d+)/)[1]);
  // What the card has not drawn is selected and not shown.
  const hidden = total - (await rowsOf(claude).count());
  await shows(page, `${total - 1} accounts and 1 key group selected, ${hidden} not shown`);
};

/** The accounts with two models of Claude's first ready one cooling for an hour. */
const cooling = (list) => {
  const one = list.find(
    (a) => a.provider === "claude" && a.status === "active" && !a.disabled && !a.unavailable,
  );
  const retry_at = new Date(Date.now() + 3_600_000).toISOString();
  const cools = (model_key) => ({
    scope: "model",
    model_key,
    reason: "quota",
    retry_at,
    remaining_seconds: 3600,
  });
  const cooldowns = [cools("claude-opus-4-1"), cools("claude-sonnet-4-5")];
  return list.map((a) => (a === one ? { ...a, cooldowns } : a));
};

async function focusKept({ open }) {
  let isOff = false;
  const change = (list) => {
    const claude = list.find((a) => a.provider === "claude" && !a.disabled);
    const seats = many([claude], 14, (i) => ({
      email: `seat-${String(i).padStart(2, "0")}@example.invalid`,
      disabled: isOff && i === 0,
    }));
    return [...seats, ...list.filter((a) => a.provider !== "claude")];
  };
  const prepare = async (p) => {
    await p.clock.install();
    await accounts(p, change);
  };
  const page = await open("accounts", { prepare });
  const claude = card(page, "Claude");
  const link = claude.getByRole("link", { name: "seat-00@example.invalid" });
  await link.focus();
  isOff = true;
  // Switched off, it sorts after the ten rows the card draws.
  const row = rowsOf(claude).filter({ hasText: "seat-00" });
  // The accounts are read every 10 s.
  await page.clock.fastForward(10_000);
  await until(async () => (await row.innerText()).includes("Disabled"), "the poll", 5_000);
  assert.ok(await link.evaluate((el) => el === document.activeElement), "the row lost focus");
}

export const accountFlows = {
  async "the accounts skeleton stands from the first paint"({ open }) {
    // Whether the loading status was there when the page's title first stood.
    const watch = () => {
      new MutationObserver((_, observer) => {
        const main = document.querySelector("[role=main]");
        if (!main?.querySelector('h1, [aria-level="1"]')) return;
        const status = main.querySelector("[role=status][aria-busy=true]");
        document.body.dataset.firstPaint = String(!!status);
        observer.disconnect();
      }).observe(document, { childList: true, subtree: true });
    };
    const page = await open("accounts", {
      prepare: async (p) => {
        await p.addInitScript(watch);
        // Never answered: the page stays loading.
        await p.route("**/admin/v0/credentials", () => {});
      },
    });
    assert.equal(await page.locator("body").getAttribute("data-first-paint"), "true");
  },

  async "a cooling model shows in the row and in the details, and can be reset from the row"({ open }) {
    const page = await open("accounts", { prepare: (p) => accounts(p, cooling) });
    const row = rowsOf(card(page, "Claude")).filter({ hasText: "Ready · 2 cooling" });
    await row.waitFor();
    const sent = writes(page);
    await actionOf(row, "Reset cooldown").click();
    await dialog(page).getByRole("button", { name: "Reset cooldown" }).click();
    await until(() => sent.some((w) => w.line.endsWith("/cooldown/reset")), "the reset request");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    // The mock has no such models cooling, so the rows stay as the flow made them.
    await row.getByRole("link").first().click();
    const whole = page.getByText("Ready · 2 models cooling", { exact: true });
    await whole.filter({ visible: true }).waitFor();
    for (const model of ["claude-opus-4-1", "claude-sonnet-4-5"]) await shows(page, model);
    await page.getByText(/^Back in /).nth(1).waitFor();
  },

  async "a batch delete closes a deleted account's details, though the list cannot be read"({
    open,
  }) {
    const page = await open("accounts");
    const claude = card(page, "Claude");
    await accountRows(claude).first().waitFor();
    const { name, row } = await firstOf(claude);
    await row.getByRole("checkbox").check();
    await row.getByRole("link", { name }).click();
    const title = page.getByRole("heading", { level: 3, name });
    await title.waitFor();
    await page.route("**/admin/v0/credentials", (route) =>
      route.request().method() === "GET"
        ? route.fulfill(refusal(500, "internal", "The list cannot be read."))
        : route.fallback(),
    );
    await bar(page).getByRole("button", { name: "Delete" }).click();
    const release = await hold(page, "/admin/v0/credentials**");
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    // A filter that the address gets while the server works stays.
    await page.evaluate(() => (location.hash += "&type=account"));
    release();
    await title.waitFor({ state: "detached" });
    assert.equal(hashOf(page), "#accounts?type=account");
  },

  async "an account's details open beside the cards and close back to its row"({ open }) {
    const page = await open("accounts");
    const { name, row } = await firstOf(card(page, "Claude"));
    await row.getByRole("link", { name }).click();
    await page.getByRole("heading", { level: 3, name }).waitFor();
    await page.getByRole("switch", { name: "Enable", exact: true }).waitFor();
    assert.match(hashOf(page), /^#accounts\?open=/);
    await page.getByRole("button", { name: "Close details" }).click();
    await page.getByRole("heading", { level: 3, name }).waitFor({ state: "detached" });
    assert.equal(hashOf(page), "#accounts");
    await until(
      () =>
        row.getByRole("link", { name }).evaluate((el) => el === document.activeElement),
      "focus back on the row",
    );
  },

  async "a selection over two cards is switched off by one request"({ open }) {
    const page = await open("accounts");
    const picked = [
      await firstOf(card(page, "Claude"), "Ready"),
      await firstOf(card(page, "Codex"), "Ready"),
    ];
    for (const { row } of picked) await row.getByRole("checkbox").check();
    await shows(page, "2 accounts selected");
    // A folded card keeps its selection, which the bar and the delete question count as not shown.
    await card(page, "Claude").getByRole("button", { name: /^Claude / }).click();
    await shows(page, "2 accounts selected, 1 not shown");
    await bar(page).getByRole("button", { name: "Delete" }).click();
    await shows(page, "1 account is not shown in the list.");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    const sent = writes(page);
    await bar(page).getByRole("button", { name: "Disable" }).click();
    await card(page, "Claude").getByRole("button", { name: /^Claude / }).click();
    for (const { row } of picked) await row.filter({ hasText: "Disabled" }).waitFor();
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
    for (const { name } of picked) assert.ok(sent[0].body.includes(name), `${name} not sent`);
  },

  async "two searches ticked one after the other are deleted together, by one question"({ open }) {
    const page = await open("accounts");
    const codex = card(page, "Codex");
    await accountRows(codex).nth(1).waitFor();
    await allDrawn(page);
    const all = page.locator("[role=main] tbody tr");
    const total = await all.count();
    const names = [await email(accountRows(codex).nth(0)), await email(accountRows(codex).nth(1))];
    const search = page.getByRole("textbox", { name: "Search accounts" });
    const header = codex.getByRole("checkbox", { name: "Select all rows" });
    const find = async (text, count) => {
      await search.fill(text);
      await until(async () => (await all.count()) === count, `${count} rows for "${text}"`);
    };
    await find(names[0], 1);
    await header.check();
    await shows(page, "1 account selected");
    await find(names[1], 1);
    assert.equal(await header.isChecked(), false, "ticked for an account that is not shown");
    await shows(page, "1 account selected, 1 not shown");
    await header.check();
    await shows(page, "2 accounts selected, 1 not shown");
    await header.uncheck();
    await shows(page, "1 account selected, 1 not shown");
    await header.check();
    await bar(page).getByRole("button", { name: "Delete" }).click();
    const question = dialog(page);
    await question.getByRole("heading", { name: "Delete 2 accounts?" }).waitFor();
    const text = await question.innerText();
    for (const name of names) assert.ok(text.includes(name), `${name} not in "${text}"`);
    assert.ok(text.includes("1 account is not shown in the list."), text);
    await question.getByRole("button", { name: "Cancel" }).click();
    await find("", total);
    await page.getByText("2 accounts selected", { exact: true }).first().waitFor();
  },

  async "the state filter is in the address, and an empty result clears it with the search"({
    open,
  }) {
    const page = await open("accounts");
    const all = page.locator("[role=main] tbody tr");
    await allDrawn(page);
    // Switched-off rows stand last, so every card is drawn in full first.
    const more = page.getByRole("button", { name: /^Show \d+ more/ });
    while (await more.count()) await more.first().click();
    const total = await all.count();
    const off = await all.filter({ hasText: "Disabled" }).count();
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Disabled" }).click();
    const other = all.filter({ hasNotText: "Disabled" });
    await until(async () => (await other.count()) === 0, "the disabled accounts alone");
    assert.ok(off > 0, "no disabled account");
    assert.equal(await all.count(), off);
    assert.equal(hashOf(page), "#accounts?state=off");
    // The details and the way back keep it.
    await all.first().getByRole("link").first().click();
    const closing = page.getByRole("button", { name: "Close details" });
    await closing.click();
    // The address changes before the page reads it: typing then would reopen the details.
    await closing.waitFor({ state: "detached" });
    await until(async () => hashOf(page) === "#accounts?state=off", "the filter kept");
    await page.getByRole("textbox", { name: "Search accounts" }).fill("no such account");
    await shows(page, "No accounts match");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await until(async () => (await all.count()) === total, "every row back");
    assert.equal(hashOf(page), "#accounts");
  },

  async "a row's switch shows busy on its row only and sends one request"({ open }) {
    const page = await open("accounts");
    const { name, row } = await firstOf(card(page, "Claude"), "Disabled");
    const toggle = row.getByRole("switch", { name: `Use ${name}` });
    const sent = writes(page);
    const release = await hold(page, "/admin/v0/credentials**");
    await toggle.click();
    const busy = page.locator("[role=main] tbody [aria-busy=true]");
    await row.locator("[aria-busy=true]").first().waitFor();
    assert.equal(await row.locator("[aria-busy=true]").count(), await busy.count());
    await toggle.click({ force: true });
    release();
    await row.filter({ hasText: "Ready" }).waitFor();
    await busy.first().waitFor({ state: "detached" });
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
  },

  async "Models rereads its sources after an account is switched, and not without a change"({
    open,
  }) {
    const page = await open("models");
    let reads = 0;
    page.on("request", (r) => (reads += r.url().endsWith("/admin/v0/model-prices") ? 1 : 0));
    const go = async (hash, title) => {
      await page.evaluate((to) => (location.hash = to), hash);
      await pageTitle(page, title).waitFor();
    };
    await page.locator("[role=main] tbody tr").first().waitFor();
    reads = 0;
    await go("#accounts", "Accounts");
    const { name, row } = await firstOf(card(page, "Claude"), "Ready");
    await go("#models", "Models");
    await page.locator("[role=main] tbody tr").first().waitFor();
    assert.equal(reads, 0, "what was just read is taken as it is");
    await go("#accounts", "Accounts");
    await row.getByRole("switch", { name: `Use ${name}` }).click();
    await row.filter({ hasText: "Disabled" }).waitFor();
    await go("#models", "Models");
    await until(() => reads === 1, "the prices read again");
  },

  async "a refused switch goes back and says why"({ open }) {
    const page = await open("accounts");
    const { name, row } = await firstOf(card(page, "Claude"), "Ready");
    await page.route("**/admin/v0/credentials**", (route) =>
      route.request().method() === "GET"
        ? route.fallback()
        : route.fulfill(refusal(500, "internal", "The disk is full.")),
    );
    const toggle = row.getByRole("switch", { name: `Use ${name}` });
    await toggle.click();
    await shows(page, "The disk is full");
    await until(() => toggle.isChecked(), "the switch back on");
  },

  async "a note being typed survives the phone width and back, and saves once"({ open }) {
    const page = await open("accounts");
    const { name, row } = await firstOf(card(page, "Claude"));
    await row.getByRole("link", { name }).click();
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
    const page = await open("accounts");
    const claude = card(page, "Claude");
    await accountRows(claude).first().waitFor();
    const all = await rowsOf(claude).count();
    const { row } = await firstOf(claude);
    const sent = writes(page);
    const ask = async () => {
      await actionOf(row, "Delete").click();
      await dialog(page).getByRole("heading", { name: "Delete 1 account?" }).waitFor();
    };
    await ask();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.deepEqual(sent, []);
    assert.equal(await rowsOf(claude).count(), all);
    await ask();
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    await row.waitFor({ state: "detached" });
    assert.equal(await rowsOf(claude).count(), all - 1);
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
  },

  async "a row's actions wait while another write runs"({ open }) {
    const page = await open("accounts");
    const claude = card(page, "Claude");
    await accountRows(claude).first().waitFor();
    const { row } = await firstOf(claude);
    const other = rowsOf(claude).filter({
      hasText: await email(accountRows(claude).nth(1)),
    });
    const release = await hold(page, "/admin/v0/credentials/**");
    const remove = actionOf(other, "Delete");
    const waits = async () => (await remove.getAttribute("aria-disabled")) === "true";
    await actionOf(row, "Renew token").click();
    await until(waits, "Delete to wait");
    release();
    await until(async () => !(await waits()), "Delete to be ready again");
  },

  async "a deleted row hands the focus to the next one"({ open }) {
    const page = await open("accounts", { prepare: (p) => p.clock.install() });
    const claude = card(page, "Claude");
    await accountRows(claude).first().waitFor();
    const { name, row } = await firstOf(claude);
    // An account or a key group, whichever stands under it.
    const links = rowsOf(claude).locator("a[data-row]");
    const drawn = (await links.allTextContents()).map((text) => text.trim());
    const next = links.filter({ hasText: drawn[drawn.indexOf(name) + 1] });
    // Deleted from its details, which the address names.
    await row.getByRole("link", { name }).click();
    await page.getByRole("heading", { level: 3, name }).waitFor();
    await page.getByRole("button", { name: "Delete", exact: true }).focus();
    await page.keyboard.press("Enter");
    const confirm = dialog(page).getByRole("button", { name: "Delete" });
    await confirm.waitFor();
    // The server deletes, and its answer comes after a poll has taken the row.
    let release, answer;
    const released = new Promise((resolve) => (release = resolve));
    const deleted = new Promise((resolve) => (answer = resolve));
    await page.route("**/admin/v0/credentials/**", async (route) => {
      if (route.request().method() === "GET") return route.fallback();
      const response = await route.fetch();
      answer(response.ok());
      await released;
      await route.fulfill({ response });
    });
    await confirm.focus();
    await page.keyboard.press("Enter");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    // A poll sent before the delete is done would still list the row.
    assert.ok(await deleted, "the delete was refused");
    // The accounts are read every 10 s.
    await page.clock.fastForward(10_000);
    await row.waitFor({ state: "detached", timeout: 5_000 });
    release();
    await until(async () => hashOf(page) === "#accounts", "no open row left in the address");
    await until(() => next.evaluate((e) => e === document.activeElement), "the next name focused");
  },

  async "a deletion passes over a folded card's rows with the focus"({ open }) {
    const page = await open("accounts?type=account");
    const claude = card(page, "Claude");
    await accountRows(claude).first().waitFor();
    await card(page, "Codex")
      .getByRole("button", { name: /^Codex / })
      .click();
    const row = rowsOf(claude).filter({ hasText: await email(accountRows(claude).last()) });
    await actionOf(row, "Delete").focus();
    await page.keyboard.press("Enter");
    await dialog(page).getByRole("button", { name: "Delete" }).focus();
    await page.keyboard.press("Enter");
    await row.waitFor({ state: "detached" });
    await until(
      () =>
        page.evaluate(() => {
          const at = document.activeElement;
          return at.matches("a[data-row]") && at.checkVisibility();
        }),
      "a shown row's name focused",
    );
  },

  async "an account opened by the keyboard keeps the focus when its card narrows"({ open }) {
    const page = await open("accounts");
    await page.setViewportSize({ width: 1100, height: 900 });
    const { name, row } = await firstOf(card(page, "Claude"));
    const link = await row.getByRole("link", { name }).elementHandle();
    await link.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { level: 3, name }).waitFor();
    // Beside the details the row has a phone's menu.
    await row.getByRole("button", { name: /^Actions for / }).waitFor();
    assert.ok(await link.evaluate((e) => e === document.activeElement), "the link lost focus");
  },

  async "a key's weight is saved by Enter as it was typed"({ open }) {
    const page = await open("accounts?provider=openai-compatibility");
    const row = rowsOf(card(page, "OpenAI-compatible")).filter({ hasText: "openrouter" });
    await actionOf(row, "Edit").click();
    // The mock's group has no model yet, and the form asks for one.
    await dialog(page).getByRole("combobox", { name: "Models" }).fill("flow-model");
    await page.keyboard.press("Tab");
    const weight = dialog(page).getByLabel("Weight of key 1", { exact: true });
    await weight.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("7");
    const sent = writes(page);
    await page.keyboard.press("Enter");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.match(sent[0].body, /"weight":7\b/);
  },

  async "a key group opens its details, its form and its delete question"({ open }) {
    const page = await open("accounts?q=openrouter");
    await page.getByText("1 result", { exact: true }).first().waitFor();
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    const compat = card(page, "OpenAI-compatible");
    await compat.getByRole("link", { name: "openrouter" }).click();
    await page.getByRole("heading", { level: 3, name: "openrouter" }).waitFor();
    await shows(page, "https://openrouter.example.invalid/api/v1");
    // Its one key, masked, and the way to its requests.
    await page.getByText(/^…\w{4}$/).waitFor();
    const requests = page.getByRole("link", { name: "View requests" });
    assert.match(
      await requests.getAttribute("href"),
      /^#activity\?view=logs&filter=openai-compatibility%3Aopenrouter$/,
    );
    assert.match(hashOf(page), /open=openai-compatibility%3A/);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await dialog(page).getByRole("heading", { name: /^Edit .* key group$/ }).waitFor();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    // Beside the open details the row has its menu; closed, the delete stands in the row.
    await page.getByRole("button", { name: "Close details" }).click();
    await actionOf(rowsOf(compat).filter({ hasText: "openrouter" }), "Delete").click();
    await dialog(page).getByRole("heading", { name: /openrouter/ }).waitFor();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    const sent = writes(page);
    await compat.getByRole("switch", { name: "Use openrouter" }).click();
    await shows(page, "Group disabled.");
    // The switch writes only over the revision of the group that it showed.
    const [check] = JSON.parse(sent[0].body).ops;
    assert.deepEqual(
      [check.op, check.kind, check.id, check.revisions.length],
      ["check", "provider", "openrouter", 1],
    );
    // A phone's row keeps the delete in its menu, and the focus goes to a row that stays.
    await page.setViewportSize({ width: 390, height: 844 });
    await compat.getByRole("button", { name: /openrouter/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    await compat.getByRole("link", { name: "openrouter" }).waitFor({ state: "detached" });
    await until(
      () => page.evaluate(() => !!document.activeElement?.matches("a[data-row]")),
      "a row's name focused",
    );
  },

  async "a provider and a type narrow the list, from a link and from the toolbar"({ open }) {
    const folded = () => localStorage.setItem("cooker-folded-providers", '["claude"]');
    const page = await open("accounts?provider=claude", {
      prepare: (p) => p.addInitScript(folded),
    });
    const other = card(page, "Codex");
    // The link unfolds the card it names, and no other provider is listed.
    const listed = accountRows(card(page, "Claude"));
    await listed.first().waitFor();
    assert.equal(await other.count(), 0);
    const pick = async (filter, option) => {
      await filter.click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    // A filter that can be searched opens from a button.
    const provider = page.getByRole("button", { name: /^Provider / });
    await pick(page.getByRole("combobox", { name: "Type" }), "API key");
    await until(async () => (await listed.count()) === 0, "the key groups alone");
    assert.ok((await rowsOf(card(page, "Claude")).count()) > 0, "no key group");
    assert.equal(hashOf(page), "#accounts?provider=claude&type=key");
    await pick(provider, "All providers");
    await other.waitFor();
    assert.equal(hashOf(page), "#accounts?type=key");
    await pick(provider, "Codex");
    await card(page, "Claude").waitFor({ state: "detached" });
    assert.equal(hashOf(page), "#accounts?type=key&provider=codex");
    const left = await rowsOf(other).count();
    await page.getByText(new RegExp(`^${left} results?$`)).first().waitFor();
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await listed.first().waitFor();
    assert.equal(hashOf(page), "#accounts");
  },

  async "the checkboxes of a card stand on one line; the page folds every card and remembers it"({
    open,
  }) {
    const page = await open("accounts");
    const boxes = card(page, "Claude").getByRole("checkbox");
    await boxes.nth(1).waitFor();
    const lefts = await boxes.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().x));
    assert.deepEqual([...new Set(lefts)], [lefts[0]], "the checkboxes of Claude's card");
    const opened = page.locator('[role=main] [role=group] > * button[aria-expanded="true"]');
    const menu = (item) => page.getByRole("button", { name: item }).click();
    await menu("Collapse all");
    await until(async () => (await opened.count()) === 0, "every card folded");
    await page.reload();
    await card(page, "Claude").waitFor();
    assert.equal(await opened.count(), 0);
    await menu("Expand all");
    await until(async () => (await opened.count()) > 0, "cards unfolded");
  },

  "a focused row keeps focus when a poll moves it past the first ten": focusKept,
  "1000 accounts draw 10 rows a card, and 50 more at a press": thousand,
};
thousand.mock = ["--accounts", "1000"];
