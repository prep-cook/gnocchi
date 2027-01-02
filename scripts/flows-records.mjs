// The flows of flows-check.mjs over what the server records: what needs handling, usage and logs.
import assert from "node:assert/strict";
import { accounts, answer, configure, dialog, refusal, rows, shows, until } from "./flows-kit.mjs";
import { pageTitle } from "./page-title.mjs";

export const recordFlows = {
  async "what needs handling is listed and counted, with a way to fix it"({ open }) {
    let broken;
    const page = await open("overview", {
      prepare: (p) =>
        accounts(p, (list) =>
          list.map((a) => {
            if (a.provider !== "claude" || a.disabled || (broken && broken !== a.email)) return a;
            broken = a.email;
            const status_message = "unauthorized (refresh token invalid)";
            return { ...a, status: "error", status_message, unavailable: true };
          }),
        ),
    });
    // The mock's own item is a key group with no models.
    await page.getByRole("link", { name: "Needs handling 2" }).click();
    await pageTitle(page, "Needs handling").waitFor();
    const items = page.locator("[role=main] li");
    await items.filter({ hasText: broken }).waitFor();
    await items.filter({ hasText: "openrouter" }).waitFor();
    assert.equal(await items.count(), 2);
    await items.filter({ hasText: broken }).getByRole("button", { name: "Sign in again" }).click();
    await dialog(page).getByRole("heading", { name: "Add a Claude account" }).waitFor();
  },

  async "usage is filtered by provider and back"({ open }) {
    const page = await open("activity");
    const chart = page.getByRole("table", { name: "Requests and failures per 10 minutes" });
    await page.getByRole("link", { name: "Codex", exact: true }).waitFor();
    const all = await chart.innerText();
    const filter = page.getByRole("button", { name: /^Provider / });
    await filter.click();
    await page.getByRole("option", { name: "Claude", exact: true }).click();
    await page.waitForURL(/provider=.*claude/);
    // The heading names the period: the mock keeps twenty buckets of ten minutes.
    await page.getByRole("heading", { name: "By provider, last 200 minutes" }).waitFor();
    await until(async () => (await chart.innerText()) !== all, "the chart of one provider");
    await filter.click();
    await page.getByRole("option", { name: "All providers" }).click();
    await page.waitForURL((url) => url.hash === "#activity");
    await filter.filter({ hasText: "All providers" }).waitFor();
  },

  async "the cost of the usage: by day, by who used it, and over another period"({ open }) {
    const page = await open("activity");
    const asked = [];
    let keyReads = 0;
    page.on("request", (r) => {
      if (r.url().includes("/usage/costs")) asked.push(new URL(r.url()).searchParams);
      if (r.url().includes("/config/resources/client-key")) keyReads += 1;
    });
    // How many days the last read of a grouping names; NaN where it left them to the server.
    const daysAsked = (group) => {
      const last = asked.findLast((query) => query.get("group") === group);
      return (Date.parse(last?.get("to")) - Date.parse(last?.get("from"))) / 86_400_000 + 1;
    };
    await page.getByRole("button", { name: "Cost", exact: true }).click();
    await page.waitForURL((url) => url.hash === "#activity?tab=cost");
    await shows(page, /^An estimate in US dollars .* as of \w+ \d+, \d+, not a bill\.$/);
    await shows(page, /^[\d.]+M tokens have no known price and are left out\.$/);

    // A bar for each of the 30 days, also those without usage; the last one says its figures.
    const days = page.getByRole("table", { name: "Cost per day" });
    assert.equal(await days.locator("tbody tr").count(), 30);
    assert.ok((await days.getByRole("cell", { name: "$0.00" }).count()) > 0);
    const chart = page.getByRole("group", { name: "Cost per day" });
    const bars = chart.locator(".recharts-surface").first();
    await bars.waitFor();
    const { width } = await bars.boundingBox();
    await bars.hover({ position: { x: width - 8, y: 60 } });
    const lastDay = await days.locator("tbody tr").last().locator("> *").first().innerText();
    assert.match(lastDay, /^\w+ \d+, \d{4}$/);
    // The table for a screen reader holds the date too, so only the tooltip counts.
    await chart.locator("[aria-live=polite]").getByText(lastDay, { exact: true }).waitFor();
    await chart.getByText(/^Cost \$[\d,]+\.\d\d$/).waitFor();
    await chart.getByText(/^Tokens [\d.]+M$/).waitFor();

    const who = page.getByRole("table").last();
    const row = (name) => who.locator("tbody tr").filter({ hasText: name });
    await row("Kimi").getByText("No price", { exact: true }).waitFor();
    await row("OpenRouter").getByText("Partly without price").waitFor();
    await row("AI Studio").getByText("< $0.01").waitFor();
    // The most expensive first, and what has no price last.
    assert.match(await who.locator("tbody tr").first().innerText(), /Claude/);
    assert.match(await who.locator("tbody tr").last().innerText(), /Kimi/);
    const isByRequests = async () => {
      const cells = await who.locator("tbody tr > :nth-child(2)").allInnerTexts();
      const counts = cells.map((text) => Number(text.replaceAll(",", "")));
      const up = counts.toSorted((a, b) => a - b);
      return [up, up.toReversed()].some((order) => String(order) === String(counts));
    };
    assert.equal(await isByRequests(), false);
    await who.getByRole("columnheader", { name: "Requests" }).getByText("Requests").click();
    await until(isByRequests, "the order by requests");
    // The table names the days of the daily answer, so midnight cannot come between the two.
    assert.equal(daysAsked("provider"), 30);
    assert.equal(keyReads, 0, "the client keys are read only to name them");

    await page.getByRole("radio", { name: "Client key" }).click();
    await page.waitForURL(/by=client_key/);
    await row("No key").waitFor();
    await row("Deleted key 3f2a91bc").waitFor();

    await page.getByRole("combobox", { name: "Period" }).click();
    await page.getByRole("option", { name: "Last 7 days" }).click();
    await page.waitForURL(/days=7/);
    await until(async () => (await days.locator("tbody tr").count()) === 7, "seven days");
    await until(() => daysAsked("client_key") === 7, "the breakdown of seven days");
    assert.equal(daysAsked("day"), 7);

    // The other view starts without this one's filters, and Back returns to them.
    await page.getByRole("button", { name: "Requests", exact: true }).first().click();
    await page.waitForURL((url) => url.hash === "#activity");
    await page.goBack();
    await page.waitForURL(/days=7/);
    await row("No key").waitFor();
  },

  async "a cost that cannot be read leaves the other groupings, and no table of other days"({
    open,
  }) {
    const page = await open("activity?tab=cost");
    const refuse = (group) =>
      page.route(
        (url) => url.pathname.endsWith("/usage/costs") && url.searchParams.get("group") === group,
        (route) => route.fulfill(refusal(500, "internal", "The store is closed")),
      );
    const kimi = page.getByRole("table").last().getByText("Kimi");
    await kimi.waitFor();
    await refuse("model");
    await page.getByRole("radio", { name: "Model" }).click();
    await shows(page, "Could not load the cost");
    await page.getByRole("heading", { name: "Breakdown" }).waitFor();
    await page.getByRole("heading", { name: "Estimated cost" }).waitFor();
    await page.getByRole("radio", { name: "Provider" }).click();
    await kimi.waitFor();
    assert.equal(await page.getByText("Could not load the cost").count(), 0);

    await refuse("day");
    await page.reload();
    await shows(page, "Could not load the cost");
    await page.getByRole("combobox", { name: "Period" }).click();
    await page.getByRole("option", { name: "Last 7 days" }).click();
    await page.waitForURL(/days=7/);
    assert.equal(await page.getByRole("table").count(), 0);
    await page.unrouteAll();
    await page.getByRole("button", { name: "Retry" }).click();
    await kimi.waitFor();
  },

  async "the logs: live requests, pause, one request's details and the other tabs"({ open }) {
    const page = await open("overview");
    await configure(page, [
      { op: "set", path: "observability/usage/usage-statistics-enabled", value: true },
      { op: "set", path: "observability/logs/request-log", value: true },
    ]);
    await page.goto(new URL("#activity?view=logs", page.url()).href);
    await page.reload();
    let takes = 0;
    page.on("request", (r) => (takes += r.url().includes("/usage/queue/drain") ? 1 : 0));
    await shows(page, "Live requests are off");
    assert.equal(takes, 0);
    await page.getByRole("button", { name: "Start" }).click();
    await rows(page).first().waitFor();

    await page.getByRole("button", { name: "Pause updates" }).click();
    const resume = page.getByRole("button", { name: /^Resume/ });
    await resume.waitFor();
    const paused = takes;
    assert.ok(paused > 0, "Live requests read the queue");
    const count = await rows(page).count();
    // A take is due every 3 s.
    await page.waitForTimeout(3_500);
    assert.equal(takes, paused);
    assert.equal(await rows(page).count(), count);

    const model = (await rows(page).first().getByRole("link").innerText()).trim();
    await rows(page).first().getByRole("link").click();
    await page.getByRole("heading", { level: 3, name: model }).waitFor();
    await shows(page, "Request ID");
    await page.getByText("Client key", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Download log" }).waitFor();
    await page.getByRole("button", { name: "Close details" }).click();
    await resume.click();

    // A line of an earlier day keeps its date in the column; one of today shows the time alone.
    const day = new Date();
    const two = (n) => String(n).padStart(2, "0");
    const today = `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
    await answer(page, "/admin/v0/logs?*", (body) => ({
      ...body,
      lines: [
        "[2020-01-02 03:04:05] [aaaaaaaa] [info ] an earlier day",
        `[${today} 06:07:08] [bbbbbbbb] [info ] this day`,
      ],
    }));
    await page.getByRole("button", { name: "Application log" }).click();
    await page.getByRole("columnheader", { name: "Level" }).waitFor();
    const timeOf = (text) =>
      rows(page).filter({ hasText: text }).first().getByRole("cell").first();
    await timeOf("an earlier day").filter({ hasText: "2020-01-02 03:04:05" }).waitFor();
    assert.equal(await timeOf("this day").innerText(), "06:07:08");
    await page.getByRole("button", { name: "Error logs" }).click();
    await page
      .getByRole("button", { name: /^Download: error-/ })
      .first()
      .waitFor();
  },

  async "a paused application log stays paused over a visit to the error logs"({ open }) {
    const page = await open("activity?view=logs&tab=app", { prepare: (p) => p.clock.install() });
    let reads = 0;
    page.on("request", (r) => (reads += new URL(r.url()).pathname === "/admin/v0/logs" ? 1 : 0));
    await rows(page).first().waitFor();
    await until(() => reads > 0, "the log is followed");
    await page.getByRole("button", { name: "Pause updates" }).click();
    const paused = reads;
    await page.getByRole("button", { name: "Error logs" }).click();
    await page.getByRole("searchbox", { name: "Search file names" }).waitFor();
    // Past the 3 s in which what was read last still counts as new.
    await page.clock.fastForward(3_500);
    await page.getByRole("button", { name: "Application log" }).click();
    const resume = page.getByRole("button", { name: "Resume updates" });
    await resume.waitFor();
    await rows(page).first().waitFor();
    await page.waitForTimeout(500);
    assert.equal(reads, paused);
    await resume.click();
    await until(() => reads > paused, "a read after Resume updates");
  },

  async "an application log paused after a failed read is read again only at Retry"({ open }) {
    let reads = 0;
    const isLog = (url) => url.pathname === "/admin/v0/logs";
    const page = await open("activity?view=logs&tab=app", {
      prepare: (p) =>
        p.route(isLog, (route) => {
          reads += 1;
          return route.fulfill(refusal(500, "internal", "The log is closed"));
        }),
    });
    await shows(page, "Could not load the application log");
    await page.getByRole("button", { name: "Pause updates" }).click();
    await page.getByRole("button", { name: "Resume updates" }).waitFor();
    // A read that was under way at the press has ended by then.
    await page.waitForTimeout(500);
    const paused = reads;
    await page.getByRole("button", { name: "Error logs" }).click();
    await page.getByRole("searchbox", { name: "Search file names" }).waitFor();
    await page.getByRole("button", { name: "Application log" }).click();
    await shows(page, "Could not load the application log");
    await page.waitForTimeout(500);
    assert.equal(reads, paused);
    await page.unroute(isLog);
    await page.getByRole("button", { name: "Retry" }).click();
    await rows(page).first().waitFor();
    await page.getByRole("button", { name: "Resume updates" }).waitFor();
  },

  async "the application log shows the management page's own requests only when asked"({ open }) {
    const line = (text) => `[2020-01-02 03:04:05] [aaaaaaaa] [info ] ${text}`;
    const lines = [line('200 | 1ms | 127.0.0.1 | GET "/admin/v0/logs"'), line("a server line")];
    const page = await open("activity?view=logs&tab=app", {
      prepare: (p) => answer(p, "/admin/v0/logs?*", (body) => ({ ...body, lines })),
    });
    const own = rows(page).filter({ hasText: "/admin/v0/logs" }).first();
    const other = rows(page).filter({ hasText: "a server line" }).first();
    await other.waitFor();
    assert.equal(await own.count(), 0);
    await page.getByRole("button", { name: "Show management page requests" }).click();
    await own.waitFor();
    await other.waitFor();
    await page.getByRole("button", { name: "Hide management page requests" }).click();
    await own.waitFor({ state: "detached" });
    await other.waitFor();
  },

  async "a server without request records says so; an unknown request is an error"({ open }) {
    const page = await open("activity?view=logs&tab=app");
    const answers = (code) =>
      page.route("**/admin/v0/logs/requests/*", (route) => route.fulfill(refusal(404, code, code)));
    await answers("records_not_kept");
    await page.goto(new URL("#activity/flowgone?view=logs&tab=app", page.url()).href);
    await page.getByRole("heading", { name: "This server keeps no request records" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Retry" }).count(), 0);

    await answers("not_found");
    await page.goto(new URL("#activity/flowother?view=logs&tab=app", page.url()).href);
    await shows(page, "Could not load the request log");
    await page.getByRole("button", { name: "Retry" }).waitFor();
  },

  async "an error log opens beside the list, with its text and its download"({ open }) {
    const page = await open("activity?view=logs&tab=errors");
    const link = rows(page).first().getByRole("link");
    const name = (await link.innerText()).trim();
    await link.click();
    await page.getByRole("heading", { name, exact: true }).waitFor();
    await shows(page, /REQUEST INFO/);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download log", exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), name);
    await page.getByRole("button", { name: "Close details" }).click();
    await page.waitForURL((url) => url.hash === "#activity?view=logs&tab=errors");
    await until(
      () => link.evaluate((element) => element === document.activeElement),
      "the focus back on the row",
    );
  },

  async "a narrowed list says how many are left; the toolbar and its empty state clear it"({
    open,
  }) {
    const page = await open("activity?view=logs&tab=app");
    await rows(page).first().waitFor();
    const search = page.getByRole("searchbox", { name: "Search text or a request ID" });
    const count = page.locator("[role=main]").getByText(/^\d+ results?$/);
    const clear = page.getByRole("button", { name: "Clear", exact: true });
    const spoken = page.locator("[data-astryx-live-region]");
    assert.equal(await count.count(), 0);
    assert.equal(await clear.count(), 0);

    const word = (await rows(page).first().getByRole("link").innerText()).trim();
    await search.fill(word);
    await count.waitFor();
    const found = await count.innerText();
    await until(async () => (await spoken.allInnerTexts()).join(" ").includes(found), "announced");

    await search.fill("no-such-line");
    await count.filter({ hasText: /^0 results$/ }).waitFor();
    await page.getByRole("heading", { name: "Nothing matches" }).waitFor();
    await page.getByRole("combobox", { name: "Filter" }).click();
    await page.getByRole("option", { name: "Errors only" }).click();
    await page.waitForURL(/filter=error/);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.waitForURL((url) => !url.hash.includes("filter="));
    assert.equal(await search.inputValue(), "");
    await rows(page).first().waitFor();
    assert.equal(await count.count(), 0);

    await page.getByRole("button", { name: "Error logs" }).click();
    await rows(page).first().waitFor();
    await page.getByRole("searchbox", { name: "Search file names" }).fill("error-");
    await count.waitFor();
    await clear.click();
    await count.waitFor({ state: "detached" });
    await page.getByRole("searchbox", { name: "Search file names" }).fill("no-such-file");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await rows(page).first().waitFor();
  },

  async "an Overview tile leads to its accounts, and its rail to the item"({ open }) {
    const page = await open("overview");
    const claude = page.getByRole("link", { name: /^Claude, \d+ \/ \d+ usable, / });
    await claude.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.hash === "#accounts?provider=claude");
    await pageTitle(page, "Accounts").waitFor();
    // That provider's card alone is listed.
    await page.getByRole("group", { name: "Claude", exact: true }).waitFor();
    assert.equal(await page.getByRole("group", { name: "Codex", exact: true }).count(), 0);

    await page.goBack();
    await pageTitle(page, "Overview").waitFor();
    // The mock's own item is a key group with no models.
    await page.getByRole("link", { name: /openrouter/ }).click();
    await page.waitForURL((url) => url.hash.startsWith("#attention?item="));
    await pageTitle(page, "Needs handling").waitFor();
    await page.getByRole("heading", { name: "openrouter" }).waitFor();
  },

  async "an Overview card says its requests, and a bar under the pointer its own"({ open }) {
    let busy;
    const page = await open("overview", {
      prepare: async (p) => {
        await answer(p, "/admin/v0/usage/upstream-keys", (body) => ({ ...body, upstream_keys: [] }));
        // One Claude account with requests in the first and the last of the five bars, the rest idle.
        await accounts(p, (list) =>
          list.map((a) => {
            if (a.provider !== "claude") return a;
            busy ??= a.id;
            const of = (i) => {
              if (a.id !== busy || (i > 0 && i < 19)) return { success: 0, failed: 0 };
              return i ? { success: 30, failed: 10 } : { success: 10, failed: 10 };
            };
            return { ...a, recent_requests: a.recent_requests.map((b, i) => ({ ...b, ...of(i) })) };
          }),
        );
      },
    });
    const claude = page.getByRole("link", { name: /^Claude, .*60 requests, 20 failed/ });
    const tile = page.locator(".astryx-clickable-card").filter({ has: claude });
    for (const figure of ["60 requests", "20 failed"])
      await tile.getByText(figure, { exact: true }).waitFor();

    const bars = tile.locator(".recharts-surface");
    await bars.waitFor();
    // The scale is in the requests of the highest bar.
    const scale = bars.locator("text").filter({ hasText: /^\d+$/ });
    assert.deepEqual(await scale.allTextContents(), ["0", "20", "40"]);
    const { width: plot } = await bars.boundingBox();
    const spans = [];
    for (const [x, requests] of [
      [plot * 0.15, 20],
      [plot - 4, 40],
    ]) {
      await bars.hover({ position: { x, y: 40 } });
      const span = tile.getByText(/^\d\d:\d\d-\d\d:\d\d$/);
      spans.push(await span.textContent());
      await tile.getByText(`Requests ${requests}`, { exact: true }).waitFor();
      await tile.getByText("Failed 10", { exact: true }).waitFor();
    }
    assert.notEqual(spans[0], spans[1]);
    // The failed part stands on the served one, not beside it.
    const part = (i) => tile.locator(".recharts-bar").nth(i).locator("path").first().boundingBox();
    const [served, lost] = await Promise.all([part(0), part(1)]);
    assert.equal(served.x, lost.x);
    assert.ok(Math.abs(lost.y + lost.height - served.y) < 1, JSON.stringify([served, lost]));

    // The line on what comes back is whole at each width.
    const lines = page.locator(".astryx-clickable-card").getByText(/^1 more usable in |^Quota resets in /);
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await lines.first().waitFor();
      const cutLines = () =>
        lines.evaluateAll((all) =>
          all
            .filter((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1)
            .map((e) => e.textContent),
        );
      // The page takes the layout of the new width a moment after the resize.
      let cut = await cutLines();
      for (let i = 0; i < 20 && cut.length; i++) {
        await page.waitForTimeout(100);
        cut = await cutLines();
      }
      assert.deepEqual(cut, [], `cut at ${width} px`);
      // Two tiles in a row beside the rail and one on a phone, each with its bars beside its figures.
      const tiles = page.locator(".astryx-clickable-card");
      const at = await Promise.all([0, 1, 2].map((i) => tiles.nth(i).boundingBox()));
      const rows = at.map(({ y }) => Math.round(y - at[0].y) > 0);
      assert.deepEqual(rows, [false, width !== 1440, true], `tiles in a row at ${width} px`);
      const chart = await tile.locator(".recharts-surface").first().boundingBox();
      const line = await lines.first().boundingBox();
      assert.ok(chart.x >= line.x + line.width, `the bars stand beside the figures at ${width} px`);
    }

    // A click on the bars is a click on the tile.
    await bars.click();
    await page.waitForURL((url) => url.hash === "#accounts?provider=claude");
  },

  async "an Overview chart is no tab stop, and a history without requests reads 0"({ open }) {
    const page = await open("overview", {
      prepare: (p) =>
        accounts(p, (list) =>
          list.map((a) => {
            if (a.provider !== "kimi") return a;
            const recent_requests = a.recent_requests.map((b) => ({ ...b, success: 0, failed: 0 }));
            return { ...a, recent_requests };
          }),
        ),
    });
    const kimi = page.getByRole("link", { name: /^Kimi, .*0 requests, 0 failed/ });
    await kimi.waitFor();
    const main = page.getByRole("main");
    await main.locator(".recharts-surface").first().waitFor();
    const tile = main.locator(".astryx-clickable-card").filter({ has: kimi });
    await tile.getByText("0 requests", { exact: true }).waitFor();
    assert.equal(await tile.locator(".recharts-surface").count(), 0);
    assert.equal(await main.locator(".recharts-wrapper [tabindex='0']").count(), 0);
  },

  async "a failed required read shows its error alone, with key usage still on its way"({ open }) {
    const page = await open("overview", {
      prepare: async (p) => {
        await p.route("**/admin/v0/usage/upstream-keys", () => {});
        await p.route("**/admin/v0/config/effective", (route) =>
          route.fulfill(refusal(500, "internal_error", "flow")),
        );
      },
    });
    // The read is tried again before it counts as failed.
    await page.getByText(/the configuration/).first().waitFor({ timeout: 15_000 });
    assert.equal(await page.getByRole("main").getByRole("status", { name: /Providers/ }).count(), 0);
  },
};
