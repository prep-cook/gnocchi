#!/usr/bin/env node
// Browser check of flows the unit tests cannot reach: the built pages served by `vite preview`
// against the mock server, with the states the mock lacks made at the network. Starts both itself.
//
//   npx vite build && CHROME_PATH=/usr/bin/google-chrome-stable node scripts/flows-check.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ui = fileURLToPath(new URL("..", import.meta.url));
const KEY = "mock";
const children = [];
const stop = () => children.forEach((child) => child.kill());
// A killed run must not leave its servers behind.
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => (stop(), process.exit(1)));

/** Starts a child and resolves with the first match of `ready` in its output. */
function start(args, env, ready) {
  const child = spawn(process.execPath, args, { cwd: ui, env: { ...process.env, ...env } });
  children.push(child);
  return new Promise((resolve, reject) => {
    let output = "";
    const read = (chunk) => {
      output += chunk;
      const match = ready.exec(output.replace(/\x1b\[[0-9;]*m/g, ""));
      if (match) resolve(match[1]);
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", () => reject(new Error(`${args[0]} exited: ${output.slice(-500)}`)));
  });
}

async function serve() {
  const mock = await start(
    ["tools/mock/server.mjs", "--port", "0", "--accounts", "24", "--key", KEY],
    {},
    /listening (http:\/\/\S+)/,
  );
  return start(
    ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", "4923"],
    { CK_BACKEND: mock },
    /(http:\/\/127\.0\.0\.1:\d+)/,
  );
}

const refusal = (status, code, detail) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify({ errors: [{ code, detail }] }),
});

/** Rewrites the answers of one route until the next page is opened. */
const answer = (page, path, change) =>
  page.route(`**${path}`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: change(await response.json()) });
  });

const accounts = (page, change) =>
  answer(page, "/admin/v0/credentials", (body) => ({
    ...body,
    credentials: change(body.credentials),
  }));

const shows = (page, text) => page.getByText(text).first().waitFor();

async function open(browser, base, hash, prepare) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  await prepare?.(page);
  await page.goto(`${base}/#${hash}`);
  await page.fill("input[type=password]", KEY);
  await page.click('form button:has-text("Connect")');
  await page.locator("h1").first().waitFor();
  return page;
}

const flows = {
  async "a few failed requests leave provider keys in service"(browser, base) {
    let usage;
    const page = await open(browser, base, "overview", (p) => {
      usage = p.waitForResponse("**/admin/v0/usage/upstream-keys");
    });
    assert.equal((await usage).status(), 200);
    await page.locator("#overview-attention a").first().waitFor();
    // The failure share waits for the key usage; before it arrives no key can be failing.
    await page.getByText(/^[\d,]+ failed$/).first().waitFor();
    assert.equal(await page.getByText("Provider keys failing").count(), 0);
  },

  async "the alias form offers only families with a signed-in account"(browser, base) {
    const page = await open(browser, base, "models", (p) =>
      accounts(p, (list) => list.filter((a) => a.provider === "codex")),
    );
    await page.getByRole("button", { name: "Add alias" }).click();
    await shows(page, "Aliases apply to signed-in accounts only, not to provider keys.");
    const family = page.getByRole("dialog").getByRole("combobox", { name: "Provider" });
    await family.filter({ hasText: "Codex" }).waitFor();
    await family.click();
    const claude = page.getByRole("option", { name: /Claude/ });
    assert.equal(await claude.getAttribute("aria-disabled"), "true");
  },

  async "accounts that arrive late do not move a picked model to another provider"(browser, base) {
    let release;
    const held = new Promise((resolve) => (release = resolve));
    const page = await open(browser, base, "models", async (p) => {
      await accounts(p, (list) => list.filter((a) => a.provider === "codex"));
      await p.route("**/admin/v0/credentials", async (route) => {
        await held;
        await route.fallback();
      });
    });
    await page.getByRole("button", { name: "Add alias" }).click();
    const dialog = page.getByRole("dialog");
    const field = dialog.getByRole("combobox", { name: "Upstream model" });
    await field.click();
    await field.pressSequentially("haiku", { delay: 60 });
    await page.getByRole("option").filter({ hasText: "haiku" }).waitFor();
    await field.press("Enter");
    const model = page.getByRole("button", { name: /Upstream model claude-haiku-4-5/ });
    await model.waitFor();
    const writes = [];
    page.on("request", (r) => r.method() !== "GET" && writes.push(r.url()));
    // Enter submits past the waiting button; no rule may be stored before the accounts are known.
    const alias = dialog.getByRole("textbox", { name: "Alias" });
    await alias.fill("late");
    await alias.press("Enter");
    await page.waitForTimeout(300);
    assert.deepEqual(writes, []);
    release();
    await shows(page, "This provider has no signed-in account, so an alias would have no effect.");
    const family = dialog.getByRole("combobox", { name: "Provider" });
    await family.filter({ hasText: "Claude" }).waitFor();
    assert.equal(await model.count(), 1);
  },

  async "the upstream model field filters, and Enter takes the first match"(browser, base) {
    const page = await open(browser, base, "models");
    await page.getByRole("button", { name: "Add alias" }).click();
    const field = page.getByRole("dialog").getByRole("combobox", { name: "Upstream model" });
    await field.click();
    await field.pressSequentially("haiku", { delay: 60 });
    const options = page.getByRole("option");
    await options.filter({ hasText: "haiku" }).waitFor();
    assert.deepEqual(await options.allInnerTexts(), ["claude-haiku-4-5"]);
    await field.press("Enter");
    await page.getByRole("button", { name: /Upstream model claude-haiku-4-5/ }).waitFor();
  },

  async "Enter opens the first result of the command palette"(browser, base) {
    const page = await open(browser, base, "overview");
    await page.keyboard.press("Control+k");
    const query = page.getByRole("dialog").getByRole("combobox");
    await query.pressSequentially("Logs", { delay: 60 });
    await page.getByRole("option").first().waitFor();
    await query.press("Enter");
    await page.waitForURL(/#activity\?view=logs$/);
  },

  async "on a phone, the drawer's Go to page row opens the palette"(browser, base) {
    const page = await open(browser, base, "overview");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /navigation|menu/i }).first().click();
    await page.getByRole("button", { name: /Go to page/ }).click();
    const query = page.getByRole("dialog").getByRole("combobox");
    await query.pressSequentially("Logs", { delay: 60 });
    await page.getByRole("option").first().waitFor();
    await query.press("Enter");
    await page.waitForURL(/#activity\?view=logs$/);
  },

  async "the first run's test step says what to do"(browser, base) {
    const page = await open(browser, base, "clients?open=use&step=test");
    await shows(page, "The test lists models with your client key. Show the key to run it.");
  },

  async "the request log setting says what the server keeps"(browser, base) {
    const page = await open(browser, base, "settings");
    await page.getByRole("tab", { name: "Logging" }).or(page.getByRole("button", { name: "Logging" })).or(page.getByRole("link", { name: "Logging" })).first().click();
    await shows(page, /Records the route, status and outcome of some requests/);
  },

  async "the usage chart has times without account files"(browser, base) {
    const page = await open(browser, base, "activity", async (p) => {
      await accounts(p, () => []);
      await answer(p, "/admin/v0/usage/upstream-keys", (body) => ({
        ...body,
        upstream_keys: [
          ...body.upstream_keys,
          { ...body.upstream_keys[0], provider: "gemini-interactions" },
        ],
      }));
    });
    const chart = page.locator("#activity-traffic svg.recharts-surface").first();
    await chart.waitFor();
    assert.match(await chart.textContent(), /\d\d:\d\d/);
    await page.getByRole("row", { name: /Interactions provider keys/ }).waitFor();
    assert.equal(await page.getByText("gemini-interactions").count(), 0);
  },

  async "the conflict toast goes away after a save that succeeds"(browser, base) {
    const page = await open(browser, base, "settings");
    await page.getByRole("tab", { name: "Logging" }).or(page.getByRole("button", { name: "Logging" })).or(page.getByRole("link", { name: "Logging" })).first().click();
    const save = async () => {
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Save 1 change" }).click();
    };
    const limit = page.getByRole("spinbutton", { name: /Log size limit/ });
    await limit.fill("5");
    await limit.press("Tab");
    // Someone else writes the same value while the page holds its copy.
    const status = await page.evaluate(async () => {
      // What the dashboard sends to have its session cookie accepted.
      const dashboard = { "X-Ck-Dashboard": "1" };
      const { headers } = await fetch("/admin/v0/config/effective", { headers: dashboard });
      const written = await fetch("/admin/v0/config/apply", {
        method: "POST",
        headers: {
          ...dashboard,
          "Content-Type": "application/json",
          "If-Match": headers.get("etag"),
        },
        body: JSON.stringify({
          ops: [{ op: "set", path: "observability/logs/logs-max-total-size-mb", value: 7 }],
        }),
      });
      return written.status;
    });
    assert.equal(status, 200);
    await save();
    const conflict = page.getByText(/changed on the server/i).first();
    await conflict.waitFor();
    await page.keyboard.press("Escape");
    await save();
    // One toast shows at a time, so the refusal would come back once this one has gone.
    const saved = page.getByText("Settings saved.").first();
    await saved.waitFor();
    await saved.waitFor({ state: "hidden", timeout: 20_000 });
    await page.waitForTimeout(500);
    assert.equal(await page.getByText(/changed on the server/i).count(), 0);
  },

  async "a disabled account lists no upstream error, and a refusal is worded"(browser, base) {
    let id;
    const page = await open(browser, base, "accounts?list=all", async (p) => {
      await accounts(p, (list) =>
        list.map((a) =>
          a.provider === "claude" && !id
            ? ((id = a.email), { ...a, disabled: true, status_message: "disabled via management API" })
            : a,
        ),
      );
      await p.route("**/admin/v0/server/latest-version", (route) =>
        route.fulfill(refusal(502, "request_failed", "Could not check the latest release.")),
      );
    });
    await page.getByRole("row").getByText(id, { exact: true }).click();
    await shows(page, "Priority");
    assert.equal(await page.getByText("disabled via management API").count(), 0);
    await page.evaluate(() => (location.hash = "settings?open=about"));
    await page.getByRole("button", { name: "Check for updates" }).click();
    await shows(page, "The server's request to the remote server failed.");
  },
};

let failed = 0;
let browser;
try {
  const base = await serve();
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  for (const [name, flow] of Object.entries(flows)) {
    try {
      await flow(browser, base);
      console.log(`PASS ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL ${name}\n  ${String(error.message).split("\n").slice(0, 6).join("\n  ")}`);
    }
    await Promise.all(browser.contexts().map((c) => c.close()));
  }
} finally {
  await browser?.close();
  stop();
}
process.exit(failed ? 1 : 0);
