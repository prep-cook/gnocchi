#!/usr/bin/env node
// Browser check of flows the unit tests cannot reach: the built pages served by `vite preview`
// against the mock server, with the states the mock lacks made at the network. Starts both itself.
//
//   npx vite build && CHROME_PATH=/usr/bin/google-chrome-stable node scripts/flows-check.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import {
  accounts,
  answer,
  focusedAccount,
  keyUsage,
  many,
  open,
  refusal,
  serve,
  shows,
  stop,
} from "./flows-kit.mjs";
import { modelFlows } from "./flows-models.mjs";
import { phoneFlows } from "./flows-phone.mjs";

const flows = {
  async "a few failed requests leave provider keys in service"(browser, base) {
    let usage;
    const page = await open(browser, base, "overview", (p) => {
      usage = p.waitForResponse("**/admin/v0/usage/upstream-keys");
    });
    assert.equal((await usage).status(), 200);
    await page.locator("#overview-attention a, #overview-attention-clear").first().waitFor();
    // The failure share waits for the key usage; before it arrives no key can be failing.
    await page.getByText(/^[\d,]+ requests? in 200 min, [\d.]+% failed$/).first().waitFor();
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

  async "Usage names a source that fails and lists it first"(browser, base) {
    let isDown = false;
    const each = (list, counts) => list.map((b) => ({ ...b, ...counts }));
    const page = await open(browser, base, "activity", async (p) => {
      // An account with many more requests, none failed.
      await accounts(p, (list) =>
        many(list, 1, () => ({ recent_requests: each(list[0].recent_requests, { success: 50, failed: 0 }) })),
      );
      await keyUsage(p, (keys) =>
        isDown
          ? null
          : keys.map((k) => ({
              ...k,
              recent_requests: each(k.recent_requests, { success: 1, failed: k.provider === "gemini" ? 1 : 0 }),
            })),
      );
    });
    await shows(page, /^Half or more of the requests failed: Gemini provider keys$/);
    const first = page.locator("tbody tr").first();
    await first.getByText("Half or more of its requests failed").waitFor();
    assert.match(await first.textContent(), /Gemini provider keys/);
    isDown = true;
    // The last report stands, and the notice says why it is an old one.
    await page
      .getByText("Provider key traffic is not up to date: The usage store does not answer.")
      .waitFor({ timeout: 20_000 });
    await first.getByText("Half or more of its requests failed").waitFor();
    isDown = false;
    // The next poll is 10 s after the one that failed, so a request before that is the button's.
    const again = page.waitForResponse("**/admin/v0/usage/upstream-keys", { timeout: 3_000 });
    await page.getByRole("button", { name: "Retry" }).click();
    assert.equal((await again).status(), 200);
    await page.getByText(/^Provider key traffic is not up to date/).waitFor({ state: "hidden", timeout: 3_000 });
    await first.getByText("Half or more of its requests failed").waitFor();
  },

  async "Usage names a failure of the key traffic that follows a server without the route"(browser, base) {
    const route = "**/admin/v0/usage/upstream-keys";
    const answers = [refusal(501, "not_implemented", "No such route."), null];
    const page = await open(browser, base, "activity", (p) =>
      p.route(route, async (r) => {
        const next = answers.length ? answers.shift() : refusal(502, "usage_unavailable", "The usage store does not answer.");
        await (next ? r.fulfill(next) : r.fallback());
      }),
    );
    await shows(page, "Provider key traffic is not reported by this server");
    await page
      .getByText("Provider key traffic is not up to date: The usage store does not answer.")
      .waitFor({ timeout: 40_000 });
    await page.getByRole("button", { name: "Retry" }).waitFor();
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
    const page = await open(browser, base, "accounts?show=disabled&provider=claude", async (p) => {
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

  async "a thousand accounts draw fewer than 100 rows, and the last group can be reached"(browser, base) {
    const page = await open(browser, base, "accounts", (p) =>
      accounts(p, (list) => many(list, 1000, (i) => (i < 995 ? {} : { disabled: true, status: "disabled" }))),
    );
    const rows = page.locator("tbody tr[data-index]");
    await rows.nth(5).waitFor();
    assert.ok((await rows.count()) < 100);
    const last = page.getByRole("button", { name: "Disabled, 5 accounts" });
    assert.equal(await last.count(), 0);
    // A focused row stays drawn, and keeps focus, when the window moves away from it.
    await page.locator('tr[data-account="copy-0"]').focus();
    await rows.nth(1).hover();
    // Heights are guesses until a row is drawn, so one turn of the wheel may stop short.
    for (let i = 0; i < 20 && !(await last.count()); i++) {
      await page.mouse.wheel(0, 100_000);
      await page.waitForTimeout(200);
    }
    await page.locator('tr[data-account="copy-999"]').waitFor();
    await last.waitFor();
    assert.ok((await rows.count()) < 100);
    assert.equal(await focusedAccount(page), "copy-0");
  },

  async "a focused account keeps focus when a poll moves the ones around it away"(browser, base) {
    let isBroken = false;
    const page = await open(browser, base, "accounts", (p) =>
      accounts(p, (list) =>
        many(list, 41, () => (isBroken ? { status: "error", status_message: "boom" } : {})),
      ),
    );
    const held = page.locator('tr[data-account="copy-1"]');
    await held.focus();
    assert.equal(await focusedAccount(page), "copy-1");
    // Its own state changes too: it says so, and stays in its group.
    isBroken = true;
    await page.getByRole("button", { name: "Needs you, 40 accounts" }).waitFor({ timeout: 20_000 });
    assert.equal(await focusedAccount(page), "copy-1");
    await held.getByText("boom").first().waitFor();
    // Still so once the window has settled around the rows that moved.
    await page.waitForTimeout(500);
    assert.equal(await focusedAccount(page), "copy-1");
    // It is drawn past the window: its place is after the 40, with a spacer between.
    assert.equal(await held.getAttribute("data-index"), "42");
    // Scrolling past every row measures it; back at the top, only the spacer's height puts the
    // held row where its index says: 40 rows and a header of its group below the first row.
    await page.locator('tbody tr[data-index="1"]').hover();
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(100);
    }
    await page.mouse.wheel(0, -100_000);
    await page.waitForTimeout(500);
    const { gap, top, header, row } = await page.evaluate(() => {
      const box = (i) => document.querySelector(`tbody tr[data-index="${i}"]`)?.getBoundingClientRect();
      return {
        gap: !box(30),
        top: box(42).top - box(1).top,
        header: box(0).height,
        row: box(1).height,
      };
    });
    assert.ok(gap, "row 30 is left out");
    // Each measured height is rounded, so the sum may be off by less than half a row.
    assert.ok(Math.abs(top - (40 * row + header)) < row / 2, `${top} for 40 × ${row} + ${header}`);
    assert.equal(await focusedAccount(page), "copy-1");
  },

  async "an account with only a weekly window has one quota bar"(browser, base) {
    const signals = {
      "anthropic-ratelimit-unified-7d-utilization": "0.40",
      "anthropic-ratelimit-unified-7d-reset": String(Math.floor(Date.now() / 1000) + 86_400),
    };
    const claude = { provider: "claude", type: "claude", quota: { observed_at: new Date().toISOString(), signals } };
    const page = await open(browser, base, "accounts", (p) => accounts(p, (list) => many(list, 1, () => claude)));
    const row = page.locator('tr[data-account="copy-0"]');
    await row.getByText("Not reported").waitFor();
    assert.equal(await row.getByRole("progressbar").count(), 1);
  },

  async "a failing key beside a working one stays failing through a failed poll, and the link lists it"(browser, base) {
    let isDown = false;
    const page = await open(browser, base, "overview", async (p) => {
      await answer(p, "/admin/v0/config/effective", (config) => {
        config["api-keys"].codex[0].keys.push({ "@id": "second", "api-key": "sk-second", auth_index: "second" });
        return config;
      });
      await keyUsage(p, (keys) =>
        isDown
          ? null
          : keys.map((k) =>
              k.provider === "codex"
                ? { ...k, recent_requests: k.recent_requests.map((b) => ({ ...b, success: 0, failed: 1 })) }
                : k,
            ),
      );
    });
    await shows(page, "Provider keys failing");
    isDown = true;
    await page.getByText(/provider key traffic/i).first().waitFor({ timeout: 20_000 });
    await shows(page, "Provider keys failing");
    await page.getByRole("link", { name: "See why" }).click();
    await page.locator('tr[data-group="codex:relay"]').waitFor();
  },

  async "Overview without the account list keeps the provider keys and their traffic"(browser, base) {
    const page = await open(browser, base, "overview", (p) =>
      p.route("**/admin/v0/credentials", (route) =>
        route.fulfill(refusal(502, "request_failed", "The credential store does not answer.")),
      ),
    );
    // The mock's fourth group has no model, so its key cannot serve.
    await shows(page, "3 of 4 provider keys can serve");
    await shows(page, "Account traffic did not load and is not counted.");
    await page.locator('a[href="#accounts?view=providers&provider=claude"]').waitFor();
    assert.equal(await page.getByText("No account can serve").count(), 0);
  },

  async "provider keys without any usage report are unknown, not ready"(browser, base) {
    const page = await open(browser, base, "overview", async (p) => {
      await accounts(p, () => []);
      await keyUsage(p, () => null);
    });
    await shows(page, "4 provider keys, state unknown");
    await page.evaluate(() => (location.hash = "accounts?view=providers"));
    await page.getByRole("button", { name: "State unknown, 3 key groups" }).waitFor();
    assert.equal(await page.getByRole("button", { name: /^Can serve/ }).count(), 0);
    // The mock's fourth group has no model, which needs no report.
    const row = page.locator('tr[data-group="openai-compatibility:openrouter"]');
    await row.getByRole("button", { name: "Add models" }).click();
    await page.getByRole("dialog").getByRole("textbox", { name: /^Models/ }).waitFor();
  },

  async "Usage without any report of the provider keys names the server's reason"(browser, base) {
    const page = await open(browser, base, "activity", (p) => keyUsage(p, () => null));
    await shows(
      page,
      "Provider key traffic did not load and is not counted: The usage store does not answer.",
    );
    assert.equal(await page.getByRole("row", { name: /provider keys/ }).count(), 0);
  },

  async "a slow usage read holds up neither a linked key group nor, after 2 s, the list"(browser, base) {
    let release;
    const held = new Promise((resolve) => (release = resolve));
    const page = await open(browser, base, "accounts?view=providers&group=codex:relay", (p) =>
      p.route("**/admin/v0/usage/upstream-keys", async (route) => {
        await held;
        await route.fallback();
      }),
    );
    // The list may keep its skeleton for 2 s; the panel does not wait for that.
    await page.locator('[aria-busy="true"] table').first().waitFor();
    const start = Date.now();
    await page.getByRole("button", { name: "Close details" }).waitFor();
    assert.equal(await page.locator("tr[data-group]").count(), 0);
    const header = page.getByRole("button", { name: "State unknown, 3 key groups" });
    await header.waitFor({ timeout: 4_000 - (Date.now() - start) });
    release();
    // The open group stays where it was; the others move.
    await page.getByRole("button", { name: "Can serve, 2 key groups" }).waitFor();
    await page.getByRole("button", { name: "State unknown, 1 key group" }).waitFor();
  },

  async "a focused key group keeps its place and focus when a poll changes its state"(browser, base) {
    let isBroken = false;
    const page = await open(browser, base, "accounts?view=providers", (p) =>
      keyUsage(p, (keys) =>
        keys.map((k) => ({
          ...k,
          recent_requests: k.recent_requests.map((b) => ({ ...b, success: 1, failed: isBroken && k.provider === "codex" ? 9 : 0 })),
        })),
      ),
    );
    const header = page.getByRole("button", { name: "Can serve, 3 key groups" });
    await header.waitFor();
    const row = page.locator('tr[data-group="codex:relay"]');
    await row.focus();
    isBroken = true;
    await row.getByText("Every key failing").first().waitFor({ timeout: 20_000 });
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute("data-group"));
    assert.equal(await focused(), "codex:relay");
    assert.equal(await header.count(), 1);
    // Closing the panel that its action opens brings focus back to it.
    await row.getByRole("button", { name: "See why" }).click();
    await page.getByRole("button", { name: "Close details" }).click();
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-group") === "codex:relay");
  },

  async "a focused account found by its message stays listed when a poll clears the message"(browser, base) {
    let isBack = false;
    const page = await open(browser, base, "accounts?q=boom", (p) =>
      accounts(p, (list) =>
        many(list, 3, (i) => (i || isBack ? {} : { status: "error", status_message: "boom" })),
      ),
    );
    const row = page.locator('tr[data-account="copy-0"]');
    await row.focus();
    await row.getByText("boom").first().waitFor();
    isBack = true;
    await row.getByText("boom").first().waitFor({ state: "hidden", timeout: 20_000 });
    assert.equal(await row.count(), 1);
    assert.equal(await focusedAccount(page), "copy-0");
  },

  async "Overview counts a focused account by its new state while its row stays in place"(browser, base) {
    let isBroken = false;
    const retry_at = new Date(Date.now() + 3_600_000).toISOString();
    const cooling = { status: "error", unavailable: true, cooldowns: [{ scope: "credential", reason: "quota", retry_at }] };
    const page = await open(browser, base, "overview", (p) =>
      accounts(p, (list) =>
        many(list, 2, (i) => (i ? {} : isBroken ? { status: "error", status_message: "boom" } : cooling)),
      ),
    );
    await shows(page, "No account needs you");
    await page.locator('a[href="#accounts/copy-0"]').first().focus();
    assert.equal(await focusedAccount(page), "copy-0");
    isBroken = true;
    await page.getByText(/^1 needs you, 0 come back/).waitFor({ timeout: 20_000 });
    assert.equal(await page.getByText("No account needs you").count(), 0);
    await page.getByRole("heading", { name: "Coming back by itself" }).waitFor();
    assert.equal(await focusedAccount(page), "copy-0");
  },

  async "a kept key usage report adds to the accounts' buckets of the same time only"(browser, base) {
    let isDown = false;
    // One request in each of 20 buckets, the first named after `from`.
    const history = (from) =>
      Array.from({ length: 20 }, (_, i) => ({ time: `b${from + i}`, success: 1, failed: 0 }));
    const page = await open(browser, base, "overview", async (p) => {
      await accounts(p, (list) =>
        many(list, 1, () => ({ recent_requests: history(isDown ? 1 : 0) })),
      );
      await keyUsage(p, (keys) =>
        isDown ? null : keys.map((k) => ({ ...k, recent_requests: history(0) })),
      );
    });
    // 20 of the account and 20 of each of the mock's four keys.
    await page.getByText(/^100 requests in 200 min/).first().waitFor();
    const stale = page.getByText("Provider key traffic is not up to date.");
    assert.equal(await stale.count(), 0);
    isDown = true;
    await stale.waitFor({ timeout: 30_000 });
    // The accounts moved on by a bucket, so each key's oldest request is off the chart.
    await page.getByText(/^96 requests in 200 min/).first().waitFor({ timeout: 30_000 });
    // Ready and failing still come from the kept report.
    assert.equal(await page.getByText(/state unknown/).count(), 0);
  },

  async "an unfinished first run does not hide what loaded when the accounts do not"(browser, base) {
    const page = await open(browser, base, "overview", async (p) => {
      await p.addInitScript(() => localStorage.setItem("cooker-start", "open"));
      await p.route("**/admin/v0/credentials", (route) =>
        route.fulfill(refusal(502, "request_failed", "The credential store does not answer.")),
      );
    });
    await shows(page, "Get started");
    await page.locator('a[href="#accounts?view=providers&provider=claude"]').waitFor();
    await shows(page, "Account traffic did not load and is not counted.");
  },

  async "a running quota check is still shown after a selection"(browser, base) {
    const page = await open(browser, base, "accounts", (p) => p.route("**/admin/v0/probes", () => {}));
    await page.getByRole("button", { name: "Check quotas" }).click();
    const running = page.getByRole("button", { name: /^Checking/ });
    await running.waitFor();
    const box = page.locator("tbody").getByRole("checkbox").first();
    await box.click();
    await running.waitFor({ state: "hidden" });
    await box.click();
    await running.waitFor();
  },

  async "enabling one account shows busy on its own row only"(browser, base) {
    const page = await open(browser, base, "accounts/copy-0", async (p) => {
      await accounts(p, (list) => many(list, 2, () => ({ disabled: true, status: "disabled" })));
      await p.route("**/admin/v0/credentials/batch", () => {});
    });
    const row = (id) => page.locator(`tr[data-account="${id}"]`);
    await row("copy-0").getByRole("checkbox").click();
    await row("copy-1").getByRole("button", { name: "Enable" }).click();
    await row("copy-1").locator('button[aria-busy="true"]').waitFor();
    // Neither the batch bar nor the open panel, which are both for the other account.
    assert.equal(await page.locator('button[aria-busy="true"]').count(), 1);
    await page.getByRole("toolbar").getByRole("button", { name: /^Enable/ }).waitFor();
    await shows(page, "Priority");
  },

  ...modelFlows,
  ...phoneFlows,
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
