// First-time user walkthrough on a fresh server. Disposable servers only (REQUIREMENTS.md, Browser
// end-to-end checks): the walk adds a client key and uploads an account.
//
//   <page-url>       the dashboard served by `vite preview` over `tools/mock/server.mjs --accounts 0`
//                    (a server that lists models for any client key, as the mock does; a fresh
//                    real server has no model until an account signs in, so the test step stays open).
//   <management-key> the server's management key (`mock` for the mock).
//
// The walk: a server whose management API is off is explained on the sign-in page; on the empty
// server the overview shows the Get started card with no step done, in both themes, on desktop and
// phone, without horizontal overflow; a client key is added by keyboard and its step reads done;
// the tool wizard shows each setup with this server's address and the key shortened, fetches the
// full key once and no sooner than it is opened, and tests it; an account on the server closes the
// card, after which the overview shows its provider tiles.
//
// What the mock cannot do, so it is not walked: a provider sign-in (the account is uploaded through
// the Management API instead) and a proxied request (the mock's accounts come with traffic), and the
// mock's /v1/models always lists models, so the "no models yet" wording is not reached. The server's
// own answer for a server without a management key is faked in the browser: a 403 that names
// CK_MANAGEMENT_PASSWORD.
//
// Usage: CHROME_PATH=... node scripts/first-run-check.mjs <page-url> <management-key> [capture-dir]
import { assertPrivateCredentialStore } from "./private-credential-store.mjs";
import { signIn as connect } from "./sign-in.mjs";
import { pageTitle } from "./page-title.mjs";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const [pageUrl, secret, dir] = process.argv.slice(2);
assert.ok(pageUrl && secret, "usage: first-run-check.mjs <page-url> <management-key> [capture-dir]");
const root = pageUrl.endsWith("/") ? pageUrl : `${pageUrl}/`;
const out = resolve(dir || "first-run");
mkdirSync(out, { recursive: true });

/** One Management API call from this script, as a client of the same server the page talks to. */
async function api(method, path, body, extra = {}) {
  const r = await fetch(new URL(path, root), {
    method,
    headers: { Authorization: `Bearer ${secret}`, ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}), ...extra },
    body,
  });
  if (!r.ok) throw new Error(`${method} ${path}: HTTP ${r.status}`);
  return { headers: r.headers, json: await r.json() };
}

// A real server signs in and stores accounts: its credential store must be private, not a real database.
// The mock keeps accounts in memory and says so in X-Ck-Version.
const probe = await api("GET", "admin/v0/config/effective");
if (probe.headers.get("x-ck-version") !== "cooker-mock") await assertPrivateCredentialStore(root, secret);
const present = (await api("GET", "admin/v0/credentials")).json.credentials.length;
assert.equal(present, 0, `not an empty server: it already has ${present} accounts (restart the mock with --accounts 0)`);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const pass = (t) => console.log(`PASS ${t}`);
const errors = [];
/** Reads of one resource with its secrets, and exports, which hold every secret. */
const secretReads = [];
const secretExports = [];

async function open(device, theme) {
  const context = await browser.newContext({ ...device, colorScheme: theme, permissions: ["clipboard-read", "clipboard-write"] });
  await context.addInitScript((t) => localStorage.setItem("cooker-theme", t), theme);
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.searchParams.get("include_secrets") !== "true") return;
    (url.pathname.endsWith("/admin/v0/config/export") ? secretExports : secretReads).push(url.pathname);
  });
  await page.goto(root);
  return page;
}
async function signIn(page) {
  await connect(page, secret);
  await pageTitle(page, "Overview").waitFor();
}
/** Wait for something the walk depends on, and say what it was when it never came. */
async function appears(locator, what, timeout = 15_000) {
  try {
    await locator.waitFor({ timeout });
  } catch {
    throw new Error(`expected ${what}, but it did not appear within ${timeout / 1000} s`);
  }
}
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const startHeading = (page) => page.getByRole("main").getByRole("heading", { name: "Get started" });
const startSteps = (page) => page.getByRole("main").getByRole("list", { name: "Get started" });
const done = (page) => startSteps(page).getByText("completed");
const mask = (key) => `${key.slice(0, 3)}…${key.slice(-4)}`;

try {
  // 1. A server started without a management key: the dashboard explains its 403.
  {
    const page = await open(desktop, "light");
    const unset = "management key not set: start the server with CK_MANAGEMENT_PASSWORD";
    await page.route(/\/admin\/v0\//, (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ errors: [{ code: "forbidden", detail: unset }] }),
      }),
    );
    await connect(page, "anything");
    // Other alerts, an empty live region among them, may exist; this is the one with the text.
    const alert = page.getByRole("alert").filter({ hasText: /\S/ });
    await appears(alert, "the sign-in page to explain that the management API is off");
    const message = await alert.textContent();
    assert.match(message, /management API is off/i);
    assert.match(message, /secret-key/);
    assert.equal(await page.getByRole("region", { name: "Notifications" }).getByRole("status").count(), 0, "no second message as a toast");
    await shot(page, "01-login-management-off-desktop-light");
    pass(`management off: "${message.trim()}"`);
    await page.context().close();
  }

  // 2. An empty server: no account, no provider key, no client key.
  const config = probe.json.config ?? probe.json;
  const revision = (await api("GET", "admin/v0/config/effective")).headers.get("etag");
  const ops = [
    { op: "set", path: "access/api-keys", value: [] },
    ...Object.keys(config["api-keys"] ?? {}).map((kind) => ({ op: "set", path: `api-keys/${kind}`, value: [] })),
  ];
  await api("POST", "admin/v0/config/apply", JSON.stringify({ ops }), { "If-Match": revision });
  const page = await open(desktop, "light");
  const main = page.getByRole("main");
  await signIn(page);
  await appears(startHeading(page), "the Get started card on an empty server");
  assert.equal(await startSteps(page).getByRole("listitem").count(), 3, "three steps");
  assert.equal(await done(page).count(), 0, "no step is done yet");
  assert.equal(await main.getByRole("button", { name: "Connect account" }).isVisible(), true);
  await shot(page, "02-overview-fresh-desktop-light");
  for (const [theme, device, name] of [
    ["dark", desktop, "03-overview-fresh-desktop-dark"],
    ["light", phone, "04-overview-fresh-phone-light"],
    ["dark", phone, "05-overview-fresh-phone-dark"],
  ]) {
    const p = await open(device, theme);
    await signIn(p);
    await appears(startHeading(p), `${name}: the Get started card`);
    assert.equal(await overflow(p), false, `${name}: no horizontal overflow`);
    await shot(p, name);
    await p.context().close();
  }
  pass("empty server: Get started has no step done in both themes, desktop and phone, without overflow");

  // 3. A client key by keyboard: the dialog comes with a key made up, Enter on its button adds it.
  await startSteps(page).getByRole("link", { name: "Create key" }).focus();
  await page.keyboard.press("Enter");
  await appears(pageTitle(page, "Client keys"), "the client keys page");
  await main.getByRole("button", { name: "Add key" }).first().focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add key" });
  await appears(dialog, "the Add key dialog");
  const key = await dialog.getByRole("textbox", { name: "Key" }).inputValue();
  assert.match(key, /^sk-/);
  await dialog.getByRole("button", { name: "Add and copy" }).focus();
  await page.keyboard.press("Enter");
  await dialog.waitFor({ state: "detached" });
  await appears(page.getByRole("row").filter({ hasText: `…${key.slice(-4)}` }), "the new key's row");
  assert.equal(await main.getByText(key, { exact: true }).count(), 0, "the table does not show the new key");
  await page.evaluate(() => (location.hash = "#overview"));
  await appears(done(page), "the key step done");
  assert.equal(await done(page).count(), 1, "one step is done");
  assert.equal(await startSteps(page).getByRole("listitem").nth(1).getByText("completed").count(), 1, "the key step is the done one");
  pass("Get started: a key added by keyboard does its step");

  // 4. The tool wizard: the full key is fetched once, and the setup is shown with it shortened.
  assert.deepEqual(secretReads, [], "ordinary pages never read a secret");
  await startSteps(page).getByRole("link", { name: "Set up a tool" }).click();
  const use = page.getByRole("dialog", { name: "Set up a tool" });
  await appears(use, "the Set up a tool dialog");
  const origin = new URL(root).origin;
  for (const tool of ["Claude Code", "Codex CLI", "Cursor", "OpenAI SDK", "Anthropic SDK", "curl"]) {
    await use.getByRole("radiogroup").getByText(tool, { exact: true }).click();
    await use.getByRole("button", { name: "Continue" }).click();
    const code = await use.locator("pre").textContent();
    if (tool === "Cursor") assert.ok(code.includes("https://your-public-address/v1"), "Cursor gets a public-address placeholder on localhost");
    else assert.ok(code.includes(origin), `${tool}: uses ${origin}`);
    assert.ok(!code.includes(key) && code.includes(mask(key)), `${tool}: the key is shown shortened`);
    if (tool === "Claude Code") {
      await use.getByRole("button", { name: "Copy settings" }).click();
      await page.getByText("Copied.", { exact: true }).first().waitFor();
      assert.equal(secretReads.length, 1, "the full key is read once, for the wizard");
      assert.match(secretReads[0], /\/admin\/v0\/config\/resources\/client-key\/[^/]+$/);
    }
    await use.getByRole("button", { name: "Back" }).click();
  }
  await use.getByRole("button", { name: "Continue" }).click();
  await use.getByRole("button", { name: "Continue" }).click();
  await appears(use.getByText(/Connection works|no models/i), "the key test result");
  await shot(page, "06-use-test-desktop-light");
  assert.equal(secretReads.length, 1, "six setups and a test read the key no second time");
  assert.deepEqual(secretExports, [], "no page asks for every secret at once");
  await use.getByRole("button", { name: "Done" }).click();
  pass(`Set up a tool: all six setups point at ${origin} with the key shortened, and the key test answers`);

  // 5. An account arrives and the card closes by itself (the poll, every 10 s).
  await page.evaluate(() => (location.hash = "#overview"));
  await appears(startHeading(page), "the card before an account");
  const form = new FormData();
  form.append("file", new Blob([JSON.stringify({ type: "claude", email: "first-run@example.invalid" })], { type: "application/json" }), "first-run-check.json");
  const upload = await fetch(new URL("admin/v0/credentials", root), { method: "POST", headers: { Authorization: `Bearer ${secret}`, "If-None-Match": "*" }, body: form });
  assert.ok(upload.ok, `account upload: HTTP ${upload.status}`);
  await startHeading(page).waitFor({ state: "detached", timeout: 30_000 }).catch(() => {
    throw new Error("expected Get started to close once the server has an account, but it is still shown");
  });
  await appears(main.getByRole("link", { name: /^Claude, / }), "the Claude tile after setup");
  await shot(page, "07-overview-ready-desktop-light");
  for (const [theme, device, name] of [
    ["dark", desktop, "08-overview-ready-desktop-dark"],
    ["light", phone, "09-overview-ready-phone-light"],
    ["dark", phone, "10-accounts-ready-phone-dark"],
  ]) {
    const p = await open(device, theme);
    await signIn(p);
    if (name.includes("accounts")) {
      await p.evaluate(() => (location.hash = "#accounts"));
      await appears(pageTitle(p, "Accounts"), `${name}: the Accounts page`);
    }
    await p.waitForTimeout(500);
    assert.equal(await startHeading(p).count(), 0, `${name}: Get started is gone`);
    assert.equal(await overflow(p), false, `${name}: no horizontal overflow`);
    await shot(p, name);
    await p.context().close();
  }
  pass("after setup: Get started is gone, in both themes and on a phone");
  assert.deepEqual(errors, []);
  pass("no page errors");
} finally {
  await browser.close();
}
