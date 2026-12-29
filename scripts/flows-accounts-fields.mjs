// The flows of flows-check.mjs on an account's own settings in its details, its proxy, model prefix,
// request headers and excluded models, and on the same proxy fields of a key group and of the server.
// The mock's cases are in tools/mock/accountSettings.mjs.
import assert from "node:assert/strict";
import { card, firstOf, keyRow } from "./flows-accounts.mjs";
import { button, details as detailsOf } from "./flows-credits.mjs";
import {
  accounts,
  answer,
  changeAccount,
  dialog,
  hold,
  refusal,
  shows,
  until,
  writes,
} from "./flows-kit.mjs";

const HEADER = `Bearer ${"long-header-value-".repeat(12)}`;
const LONG_PROXY = `socks5://${"long-proxy-name.".repeat(12)}example.invalid:9050`;
const PROXY = "http://proxy.example.invalid:8080";
const AGAIN = "The address or the user name changed. Enter the password again.";
const STORED = "Stored. A new password replaces it.";

/** Opens the details of Claude's first account. */
async function details(page) {
  const { name, row } = await firstOf(card(page, "Claude"));
  await row.getByRole("link", { name }).click();
  await page.getByRole("heading", { level: 3, name }).waitFor();
}

/** Opens the folded part, which opens by itself once a stored value is read. */
async function unfold(page) {
  const more = page.getByRole("button", { name: "More settings" });
  await until(async () => {
    if (await field(page, "Proxy address").isVisible()) return true;
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    return false;
  }, "the folded settings");
}

const field = (scope, name) => scope.getByRole("textbox", { name, exact: true });
// The names of optional fields end in a word that says so.
const USER = /^User name/;
const PASSWORD = /^Password/;
const save = (page) => button(page, "Save");
const saved = (page) =>
  page.getByRole("button", { name: "Save", exact: true, disabled: true }).waitFor();
const proxyOf = (scope) =>
  Promise.all(["Proxy address", USER, PASSWORD].map((name) => field(scope, name).inputValue()));
/** Whether the page has the stored password anywhere, its fields included. */
const holdsPassword = (page) =>
  page.evaluate(() =>
    [document.body.innerHTML, ...[...document.querySelectorAll("input")].map((e) => e.value)]
      .join("\n")
      .includes("mock-password"),
  );

/** Every account's own settings are `own`. */
const withOwn = (own) => (page) =>
  answer(page, "/admin/v0/credentials/*", (body) => ({
    ...body,
    ...{ proxy_url: null, prefix: null, headers: {}, excluded_models: [] },
    ...own,
  }));

const cases = {
  async "a stored proxy password is never shown, stays for its proxy alone and is asked for again"({
    open,
  }) {
    const downloads = [];
    const prepare = (p) =>
      p.on("request", (r) => r.url().endsWith("/download") && downloads.push(r.url()));
    const { page } = await detailsOf(open, "night-jobs@studio.example", { prepare }, "Claude");
    await field(page, PASSWORD).waitFor();
    assert.deepEqual(await proxyOf(page), [PROXY, "relay", ""]);
    await shows(page, STORED);
    assert.equal(await holdsPassword(page), false, "the password is in the page");
    const sent = writes(page);
    await field(page, "Note").fill("note alone");
    await save(page).click();
    await saved(page);
    assert.deepEqual(JSON.parse(sent[0].body), { note: "note alone" });

    await field(page, "Proxy address").fill("http://other.example.invalid:3128");
    await shows(page, AGAIN);
    await save(page).click();
    assert.equal(sent.length, 1, "sent without its password");
    await field(page, PASSWORD).fill("p@:/#%密");
    await save(page).click();
    await saved(page);
    assert.deepEqual(JSON.parse(sent[1].body), {
      proxy_url: "http://relay:p%40%3A%2F%23%25%E5%AF%86@other.example.invalid:3128",
    });
    // The form follows the answer of the write: the new password is stored and gone from the field.
    await shows(page, STORED);
    assert.deepEqual(await proxyOf(page), ["http://other.example.invalid:3128", "relay", ""]);
    assert.deepEqual(downloads, [], "the credential document was read");
  },

  async "a header with a new value keeps its row when another operator removes it"({ open }) {
    const name = "night-jobs@studio.example";
    const { page } = await detailsOf(open, name, undefined, "Claude");
    await field(page, "X-Team").fill("mine");
    await changeAccount(page, name, { headers: { "X-Team": "" }, prefix: "theirs" });
    const sent = writes(page);
    await save(page).click();
    // The refusal reads the account's settings again, so the form shows what is stored now.
    const prefix = field(page, "Model prefix");
    await until(async () => (await prefix.inputValue()) === "theirs", "the settings read again");
    assert.equal(await field(page, "X-Team").count(), 1, "the header is sent without a row");
    assert.equal(await field(page, "X-Team").inputValue(), "mine");
    await save(page).click();
    await saved(page);
    assert.deepEqual(JSON.parse(sent[1].body), { headers: { "X-Team": "mine" } });
  },

  async "a key group's pasted proxy is split, and asks for the group's keys again"({ open }) {
    const page = await open("accounts?q=relay-backup");
    await keyRow(card(page, "Codex"), "relay-backup")
      .getByRole("link", { name: "relay-backup" })
      .click();
    await button(page, "Edit").click();
    const form = dialog(page);
    await field(form, "Proxy address").waitFor();
    assert.deepEqual(await proxyOf(form), [PROXY, "relay", ""]);
    const sent = writes(page);
    await field(form, "Proxy address").fill("socks5://ops:p%40ss@10.0.0.2:1080");
    assert.deepEqual(await proxyOf(form), ["socks5://10.0.0.2:1080", "ops", "p@ss"]);
    await button(form, "Save").click();
    await shows(page, "Enter this key again, because the base URL or the proxy changed.");
    assert.deepEqual(sent, []);
    await form.getByRole("textbox", { name: /^Key 1 / }).fill("sk-flow-again");
    await button(form, "Save").click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.match(sent[0].body, /"proxy-url":"socks5:\/\/ops:p%40ss@10\.0\.0\.2:1080"/);
    assert.match(sent[0].body, /"api-key":"sk-flow-again"/);
  },

  async "the outbound proxy asks for its password again, and the review shows dots for it"({
    open,
  }) {
    const page = await open("overview?open=settings&section=requests");
    const settings = dialog(page);
    await field(settings, "Proxy address").waitFor();
    assert.deepEqual(await proxyOf(settings), ["socks5://127.0.0.1:1080", "gateway", ""]);
    const sent = writes(page);
    await field(settings, USER).fill("ops");
    await shows(page, AGAIN);
    await field(settings, USER).fill("gateway");
    await page.getByText("1 unsaved change").waitFor({ state: "detached" });
    await field(settings, "Proxy address").fill("http://ops:flow-password@10.0.0.2:3128");
    assert.deepEqual(await proxyOf(settings), ["http://10.0.0.2:3128", "ops", "flow-password"]);
    await button(page, "Save changes").click();
    await dialog(page).getByText("http://ops:•••@10.0.0.2:3128").waitFor();
    assert.equal(await dialog(page).getByText("flow-password").count(), 0);
    await button(dialog(page), "Save 1 change").click();
    await shows(page, "Settings saved.");
    const [op] = JSON.parse(sent[0].body).ops;
    assert.equal(op.value, "http://ops:flow-password@10.0.0.2:3128");
    assert.equal(op.expect, "socks5://gateway:$secret@127.0.0.1:1080");
  },
};
for (const flow of Object.values(cases)) flow.mock = ["--scenario", "cases"];

export const ownFlows = {
  ...cases,

  async "an account's proxy, prefix, header and excluded model are saved by one request"({ open }) {
    const page = await open("accounts");
    await details(page);
    await unfold(page);
    await field(page, "Proxy address").fill(LONG_PROXY);
    await field(page, "Model prefix").fill("flow");
    await button(page, "Add header").click();
    await field(page, "Name").fill("X-Flow");
    await field(page.getByRole("group", { name: "X-Flow" }), "Value").fill(HEADER);
    await page.getByRole("combobox", { name: "Excluded models" }).fill("flow-model");
    await page.keyboard.press("Tab");
    await page.setViewportSize({ width: 393, height: 852 });
    const sheet = page.getByRole("dialog", { name: /^Details of / });
    await field(sheet, "Value").waitFor();
    assert.equal(await field(sheet, "Value").inputValue(), HEADER);
    assert.equal(await field(sheet, "Proxy address").inputValue(), LONG_PROXY);
    // The sheet scrolls by itself, so a field past its edge does not widen the page.
    const width = await sheet.evaluate((e) =>
      Math.max(
        document.scrollingElement.scrollWidth,
        ...[...e.querySelectorAll("input, button")].map((c) => c.getBoundingClientRect().right),
      ),
    );
    assert.ok(width <= 393, `the form is ${width} px wide`);
    const sent = writes(page);
    await save(page).click();
    await saved(page);
    assert.equal(sent.length, 1, sent.map((w) => w.line).join(", "));
    const body = JSON.parse(sent[0].body);
    assert.equal(body.proxy_url, LONG_PROXY);
    assert.equal(body.prefix, "flow");
    assert.deepEqual(body.headers, { "X-Flow": HEADER });
    assert.ok(body.excluded_models.includes("flow-model"), sent[0].body);
    assert.ok(!("note" in body) && !("priority" in body), sent[0].body);
    // Read again from the server: the part stands open, and the header's value is not shown.
    await page.reload();
    await field(page, "X-Flow").waitFor();
    assert.equal(await field(page, "X-Flow").inputValue(), "");
    assert.equal(await field(page, "Proxy address").inputValue(), LONG_PROXY);
  },

  async "a proxy that cannot be shown says so, and is sent only to remove it"({ open }) {
    const prepare = withOwn({ proxy_url: "$secret", headers: { "X-Team": "$secret" } });
    const page = await open("accounts", { prepare });
    await details(page);
    await field(page, "X-Team").waitFor();
    const proxy = field(page, "Proxy address");
    assert.equal(await proxy.inputValue(), "");
    assert.equal(await proxy.getAttribute("placeholder"), "Set, but cannot be shown");
    assert.ok(await field(page, PASSWORD).isDisabled());
    await page.getByRole("checkbox", { name: "Remove the stored proxy" }).check();
    await button(page, "Remove header X-Team").click();
    const sent = writes(page);
    await save(page).click();
    await until(() => sent.length === 1, "the write");
    assert.deepEqual(JSON.parse(sent[0].body), { proxy_url: null, headers: { "X-Team": "" } });
  },

  async "a refused proxy says why at its field alone"({ open }) {
    const page = await open("accounts", { prepare: withOwn({}) });
    await details(page);
    await unfold(page);
    const proxy = field(page, "Proxy address");
    const sent = writes(page);
    await proxy.fill("ftp://proxy.example.invalid");
    await save(page).click();
    await shows(page, "Enter direct, none, or an http");
    assert.deepEqual(sent, []);
    await proxy.fill("http://proxy.refused.invalid:3128");
    await save(page).click();
    await shows(page, "this proxy is not allowed");
    assert.equal(await proxy.getAttribute("aria-invalid"), "true");
    const toast = page.getByRole("region", { name: /toast|notification/i });
    assert.equal(await toast.getByText("this proxy is not allowed").count(), 0, "said in a toast");
  },

  async "a refusal is a toast once its header's row is removed or the account is closed"({ open }) {
    const path = "/admin/v0/credentials/*";
    const why = "X-Flow is not allowed";
    const leave = {
      row: (page) => button(page, "Remove header X-Flow").click(),
      async account(page) {
        await button(page, "Close details").click();
        await button(page, "Discard changes").click();
      },
    };
    for (const [what, away] of Object.entries(leave)) {
      const page = await open("accounts", { prepare: withOwn({}) });
      await details(page);
      await unfold(page);
      await button(page, "Add header").click();
      await field(page, "Name").fill("X-Flow");
      await field(page, "Value").fill("1");
      await page.route(`**${path}`, (route) =>
        route.request().method() === "GET"
          ? route.fallback()
          : route.fulfill(refusal(400, "invalid_body", why, "/headers/X-Flow")),
      );
      const release = await hold(page, path);
      const sent = writes(page);
      await save(page).click();
      await until(() => sent.length === 1, "the write");
      await away(page);
      await field(page, what === "row" ? "Value" : "Note").waitFor({ state: "detached" });
      release();
      await page.getByRole("region", { name: "Notifications" }).getByText(why).waitFor();
    }
  },

  async "an account without a stored document has no fields, and no line above them"({ open }) {
    const prepare = (p) =>
      accounts(p, (list) => list.map((a) => ({ ...a, runtime_only: true })));
    // In the phone's sheet, as the panel's resize handle is a separator too.
    const page = await open("accounts", { prepare, phone: true });
    const { name, row } = await firstOf(card(page, "Claude"));
    await row.getByRole("link", { name }).click();
    const sheet = page.getByRole("dialog", { name: `Details of ${name}` });
    await sheet.getByRole("heading", { level: 3, name }).waitFor();
    assert.equal(await field(sheet, "Note").count(), 0);
    assert.equal(await save(sheet).count(), 0);
    assert.equal(await sheet.getByRole("separator").count(), 0, "a divider is drawn");
  },
};
