// End-to-end account sign-in through the dashboard. Disposable servers only.
//
// --mode fake: a server built to send its provider logins to scripts/fake-logins.mjs (the
//   released binary cannot). Claude and Codex finish through a pasted callback
//   URL, Devin through a pasted callback to the server's /callback, Kimi, Meta and xAI
//   through the device-code flow; each new credential must appear in the
//   list. Providers the server lacks must turn into an honest "not available" message.
// --mode dead: the shipped binary with requests.proxy-url on a dead port. A pasted callback
//   must end in an honest failure, never "Connected". No request reaches a provider.
// --mode stub: fake management responses check relative and absolute login URLs,
//   copied links and unsafe schemes, including under a reverse-proxy path prefix, and a
//   sign-in the server forgot while the tab was hidden (the account list decides the result).
//
// Usage: CHROME_PATH=... node scripts/oauth-check.mjs <page-url> --mode fake|dead|stub [capture-dir]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { assertPrivateCredentialStore } from "./private-credential-store.mjs";
import { signIn } from "./sign-in.mjs";

const [url, , mode, dir] = process.argv.slice(2);
assert.ok(url && ["fake", "dead", "stub"].includes(mode), "usage: oauth-check.mjs <page-url> --mode fake|dead|stub [capture-dir]");
// fake and dead sign in through a real server; stub mode answers every request itself.
if (mode !== "stub") await assertPrivateCredentialStore(url, "orb-dashboard-test-only");
const out = resolve(dir || "oauth-check");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const main = page.getByRole("main");
// Connect account is a dialog over the page: choose a way, authorize, result.
const dialog = page.getByRole("dialog");
const button = (name) => dialog.getByRole("button", { name, exact: true });
const pass = (t) => console.log(`PASS ${t}`);
const way = (provider) => dialog.getByRole("checkbox", { name: new RegExp(`^${provider.replace(/[().]/g, "\\$&")}(?! \\()`) });
/** The toasts, if any, must not still say a sign-in is in progress once it has finished. */
async function noProgressToast(when) {
  const toast = await page.getByRole("region", { name: "Notifications" }).textContent({ timeout: 500 }).catch(() => "");
  assert.ok(!/sent|finishing|waiting/i.test(toast), `${when}: stale toast "${toast.trim()}"`);
}

async function choose(provider) {
  // The box is visually hidden under its card: toggle it from the keyboard.
  await way(provider).press("Space");
  await button("Continue").click();
}
/** Start a sign-in and return the state from the provider link. */
async function begin(provider) {
  await choose(provider);
  await dialog.getByText("Waiting for approval").waitFor();
  const href = await dialog.getByRole("link", { name: "Open sign-in page" }).getAttribute("href");
  return { href, state: new URL(href).searchParams.get("state") };
}
/** Back to the choice of a way, from a result. */
async function leave() {
  await button("Back").click();
  await way("Claude").waitFor();
}
/** Back while a sign-in waits cancels it on the server. */
async function cancel() {
  const sent = page.waitForRequest((r) => r.method() === "DELETE" && /\/sign-ins\/[^/]+$/.test(new URL(r.url()).pathname), { timeout: 5000 });
  await leave();
  await sent;
}
const connectDialog = async () => {
  await page.evaluate(() => (location.hash = "#overview?open=connect"));
  await way("Claude").waitFor();
};
async function paste(redirect) {
  await dialog.getByText("The browser ended on a page that won’t load").click();
  await dialog.getByLabel("Paste that page’s full address").fill(redirect);
  await button("Send").click();
}

try {
  let loginUrl = `./oauth-guide#state=${"a".repeat(64)}`;
  const fixture = { name: "fixture.json", type: "claude", disabled: true, email: "operator@example.invalid", updated_at: "2026-11-01T09:00:00Z" };
  let files = [fixture],
    status = { status: "pending" },
    credsFail = false,
    delay = 0,
    polls = [],
    usage = 200,
    readFor, // the credential the last usage read named
    reads = 0,
    hold = null,
    credsLeft = Infinity,
    signedIn = false;
  if (mode === "stub") {
    // A tab the test can hide, and polling slowed thirtyfold, so a status read right after the
    // tab comes back can only be the one its return triggered.
    await page.context().addInitScript(() => {
      window.__hidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__hidden });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (window.__hidden ? "hidden" : "visible") });
      window.__setHidden = (v) => {
        window.__hidden = v;
        // As the browser's own event, which reaches window listeners (the query library's).
        document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
      };
      const slow = window.setInterval;
      // A hidden tab keeps the real pace, so polling that goes on there shows.
      window.setInterval = (f, ms, ...a) => {
        let shown = 0;
        return slow(() => (window.__hidden || ++shown % 30 === 0) && f(...a), ms);
      };
    });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.context().route("**/*", async (route) => {
      const request = new URL(route.request().url());
      if (request.origin !== new URL(url).origin) return route.abort();
      const path = request.pathname.split(/\/admin\/v0\//)[1];
      if (path === "session") {
        // As the server: GET answers 401 until a POST has made a session.
        const method = route.request().method();
        if (method !== "GET") signedIn = method === "POST";
        return route.fulfill({ status: signedIn || method === "DELETE" ? 204 : 401, headers: { "X-Ck-Commit": "fixture" } });
      }
      if (path !== undefined) {
        let body;
        if (path === "config/effective") body = {};
        else if (path === "credentials") {
          // credsLeft: how many more account-list reads succeed before they start failing.
          if (credsFail || credsLeft-- <= 0) return route.fulfill({ status: 500, json: { errors: [{ code: "fixture", detail: "fixture: read failed" }] } });
          body = { credentials: files, links: [] };
        }
        else if (path === "probes") {
          reads++;
          readFor = route.request().postDataJSON().auth_index;
          const code = usage;
          // A held read answers, with the status it was sent under, only when released.
          if (hold) await hold.promise;
          const reset = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
          body = { status_code: code, body: code === 200 ? JSON.stringify({ five_hour: { utilization: 37, resets_at: reset(2) }, seven_day: { utilization: 62, resets_at: reset(50) } }) : "{}" };
        }
        else if (path === "sign-ins")
          return route.fulfill({ status: 202, json: { id: "fixture-sign-in", provider: "claude", flow: "browser", status: "pending", url: loginUrl } });
        else if (path === "sign-ins/fixture-sign-in" && route.request().method() === "DELETE") {
          assert.equal(request.pathname, new URL("admin/v0/sign-ins/fixture-sign-in", url).pathname);
          body = { cancelled: true };
        }
        else if (path === "sign-ins/fixture-sign-in") {
          body = status && { id: "fixture-sign-in", provider: "claude", ...status };
          polls.push(Date.now());
          if (delay) await new Promise((r) => setTimeout(r, delay));
          if (!body) return route.fulfill({ status: 404, json: { errors: [{ code: "not_found", status: 404, detail: "no such sign-in" }] } });
        }
        else if (path === "usage/upstream-keys") body = { upstream_keys: [], links: [] };
        else throw new Error(`Unexpected management request: ${path}`);
        return route.fulfill({ json: body, headers: { "X-Ck-Commit": "fixture" } });
      }
      if (request.pathname.endsWith("/oauth-guide"))
        return route.fulfill({ contentType: "text/html", body: "<h1>Sign-in guide</h1>" });
      return route.continue();
    });
  }
  await page.goto(url);
  await signIn(page, "orb-dashboard-test-only");
  await main.waitFor();
  await page.evaluate(() => (location.hash = "#accounts?list=all"));
  await main.getByText("operator@example.invalid").first().waitFor();
  await connectDialog();

  if (mode === "stub") {
    const prefix = new URL(".", url).href;
    for (const [input, expected] of [
      [loginUrl, `${prefix}oauth-guide#state=${"a".repeat(64)}`],
      ["/oauth-guide#state=root", `${new URL(url).origin}/oauth-guide#state=root`],
      ["https://provider.example.invalid/authorize?state=https", "https://provider.example.invalid/authorize?state=https"],
      ["http://provider.example.invalid/authorize?state=http", "http://provider.example.invalid/authorize?state=http"],
    ]) {
      loginUrl = input;
      const { href } = await begin("Claude");
      assert.equal(href, expected, "sign-in link is absolute and preserves the document's path prefix");
      await button("Copy link").click();
      await page.getByText("Link copied.", { exact: true }).first().waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected);
      if (input.startsWith("./")) {
        const popup = page.waitForEvent("popup");
        await dialog.getByRole("link", { name: "Open sign-in page" }).click();
        const guide = await popup;
        await guide.getByRole("heading", { name: "Sign-in guide" }).waitFor();
        assert.equal(guide.url(), expected);
        await guide.close();
        await page.screenshot({ path: `${out}/oauth-stub-waiting.png` });
      }
      await cancel();
    }
    pass("stub: relative URLs preserve path prefixes; absolute HTTP(S), copied links, guide navigation and cancellation work");
    for (const input of ["javascript:alert(1)", "data:text/html,unsafe", "file:///tmp/unsafe", "mailto:unsafe@example.invalid"]) {
      loginUrl = input;
      await choose("Claude");
      const refused = page.getByText("The server returned an unsafe sign-in URL.").first();
      await refused.waitFor();
      assert.equal(await dialog.getByRole("link", { name: "Open sign-in page" }).count(), 0);
      await page.getByRole("button", { name: /^Dismiss/ }).first().click();
      await refused.waitFor({ state: "hidden" });
    }
    pass("stub: javascript, data, file and mailto URLs cannot start a session");

    // The server forgets a finished sign-in after half an hour and answers 404 (`null` here). A tab that was away longer reads the status as it comes
    // back, and claims success only for exactly one new credential name of exactly this
    // built-in provider between two successful reads; anything else is "Result unavailable".
    loginUrl = "https://provider.example.invalid/authorize?state=expired";
    const unknown = "The proxy no longer has this sign-in’s result. Check Accounts to see whether it was added.";
    const kimi = { name: "kimi-old.json", type: "kimi", email: "old@example.invalid", updated_at: "2026-11-01T09:00:00Z" };
    const fresh = (name, type) => ({ name, type, email: `${name}@example.invalid`, updated_at: "2026-11-03T09:00:00Z" });
    for (const [what, who, before, after, expected, fail] of [
      ["no new credential", "Kimi", [kimi], [kimi], unknown],
      ["one new name", "Kimi", [kimi], [kimi, fresh("kimi-new", "kimi")], "kimi-new@example.invalid appeared during this sign-in."],
      // A refresh, an upload or another sign-in rewrites a file: same name, newer mtime.
      ["an unrelated rewrite", "Kimi", [kimi], [{ ...kimi, updated_at: "2026-11-03T09:00:00Z" }], unknown],
      ["a failed read after", "Kimi", [kimi], [kimi, fresh("kimi-new", "kimi")], "fixture: read failed", true],
      ["a kimi credential for a kimi-ai sign-in", "Kimi (kimi.ai)", [kimi], [kimi, fresh("kimi-new", "kimi")], unknown],
    ]) {
      (files = before), (status = { status: "pending" }), (credsFail = false);
      await begin(who);
      await page.evaluate(() => window.__setHidden(true));
      (files = after), (status = null), (credsFail = !!fail);
      polls = [];
      await page.waitForTimeout(2500);
      assert.equal(polls.length, 0, `${what}: no status reads while the tab is hidden`);
      const back = Date.now();
      await page.evaluate(() => window.__setHidden(false));
      await dialog.getByText(expected, { exact: true }).waitFor({ timeout: 5000 });
      assert.ok(polls.length === 1 && polls[0] - back < 1000, `${what}: one status read as the tab came back (${polls.map((t) => t - back)} ms)`);
      const phase = fail ? "Waiting for approval" : expected === unknown ? "Result unavailable" : "Connected";
      await dialog.getByText(phase, { exact: true }).waitFor();
      assert.ok(!/in rotation/.test(await dialog.textContent()), `${what}: no "in rotation" claim`);
      await page.screenshot({ path: `${out}/oauth-expired-${what.replaceAll(" ", "-")}.png` });
      // A failed read decides nothing: Retry reads again, and the new name then counts.
      if (fail) {
        credsFail = false;
        await button("Retry").click();
        await dialog.getByText("kimi-new@example.invalid appeared during this sign-in.", { exact: true }).waitFor({ timeout: 5000 });
      }
      await leave();
    }
    credsFail = false;
    pass("stub: returning to the tab reads the status at once; a forgotten sign-in counts only one new name of exactly its built-in provider, read successfully, and is otherwise \"Result unavailable\"; a failed read offers Retry and decides nothing");

    // A status reply delayed past a cancel and a new start belongs to the old sign-in only.
    (files = [kimi]), (status = { status: "pending" });
    await begin("Kimi");
    await page.evaluate(() => window.__setHidden(true));
    (status = { status: "failed", error: "fixture: the old sign-in failed" }), (delay = 2000), (polls = []);
    await page.evaluate(() => window.__setHidden(false));
    // The old sign-in's request must have taken the error before the next one starts.
    for (let i = 0; !polls.length && i < 100; i++) await page.waitForTimeout(20);
    assert.equal(polls.length, 1, "the old sign-in read its status");
    status = { status: "pending" };
    await cancel();
    await begin("Kimi");
    await page.waitForTimeout(2500);
    delay = 0;
    assert.equal(await dialog.getByText("Waiting for approval").count(), 1, "the new sign-in still waits");
    assert.equal(await dialog.getByText("fixture: the old sign-in failed").count(), 0, "the old reply was dropped");
    await cancel();
    pass("stub: a status reply delayed past cancel and restart does not change the new sign-in");

    // An ordinary "ok" for an account that was disabled before: a re-login keeps it disabled,
    // so the panel must not claim it serves.
    (files = [{ ...kimi, disabled: true }]), (status = { status: "pending" });
    await begin("Kimi");
    status = { status: "completed" };
    await page.evaluate(() => (window.__setHidden(true), window.__setHidden(false)));
    await dialog.getByText("Saved on the server.", { exact: true }).waitFor({ timeout: 5000 });
    await dialog.getByText("Connected", { exact: true }).waitFor();
    assert.ok(!/in rotation/.test(await dialog.textContent()), 'ok: no "in rotation" claim');
    await page.screenshot({ path: `${out}/oauth-ok-disabled.png` });
    await leave();
    pass("stub: an ordinary successful sign-in says it was saved, never that it is in rotation");

    // A confirmed sign-in with a new Claude credential: its usage is read once, the bars come
    // from that read, and Connect another starts the next sign-in.
    const claudeNew = { name: "claude-new.json", type: "claude", auth_index: "claude-new", email: "new@example.invalid", status: "active", updated_at: "2026-11-05T09:00:00Z" };
    const connected = async (after, code, end = { status: "completed" }) => {
      (files = [fixture]), (status = { status: "pending" }), (usage = code), (reads = 0);
      await begin("Claude");
      (files = after), (status = end);
      await page.evaluate(() => (window.__setHidden(true), window.__setHidden(false)));
    };
    await connected([fixture, claudeNew], 200);
    await dialog.getByText("Connected", { exact: true }).waitFor({ timeout: 5000 });
    await dialog.getByText("new@example.invalid").waitFor();
    assert.deepEqual(await dialog.getByRole("progressbar").evaluateAll((m) => m.map((e) => Number(e.getAttribute("aria-valuenow")))), [37, 62]);
    assert.deepEqual([reads, readFor], [1, "claude-new"], "one usage read, of the new account");
    assert.match(await dialog.textContent(), /Claude: Ready/);
    assert.ok(!/in rotation/.test(await dialog.textContent()), 'verified: no "in rotation" claim');
    await page.screenshot({ path: `${out}/oauth-verified.png` });
    status = { status: "pending" }; // a new sign-in reads its status at once
    await button("Connect another Claude account").click();
    await dialog.getByText("Waiting for approval").waitFor();
    await cancel();
    pass("stub: a verified sign-in reads usage once, shows those bars, and Connect another starts a new sign-in");

    // The same, when the server forgot the sign-in and the new name decides it: the usage
    // read must still find the new account in the reloaded list.
    await connected([fixture, { ...claudeNew, name: "claude-late.json", auth_index: "claude-late", email: "late@example.invalid" }], 200, null);
    await dialog.getByText("Connected", { exact: true }).waitFor({ timeout: 5000 });
    await dialog.getByRole("progressbar").first().waitFor({ timeout: 5000 });
    assert.deepEqual([reads, readFor], [1, "claude-late"], "one usage read, of the account found by its new name");
    status = { status: "pending" }; // a new sign-in reads its status at once
    await button("Connect another Claude account").click();
    await dialog.getByText("Waiting for approval").waitFor();
    await cancel();
    pass("stub: a forgotten sign-in found by its new name still gets its usage read and bars");

    // The provider refuses the new token's usage read: the error, no bars, and Try again
    // within 2 minutes sends nothing.
    const refusedNew = { ...claudeNew, name: "claude-refused.json", auth_index: "claude-refused", email: "refused@example.invalid" };
    await connected([fixture, refusedNew], 401);
    await dialog.getByText("Provider refused", { exact: true }).waitFor({ timeout: 5000 });
    await dialog.getByText(/rejected the account's token \(HTTP 401\)/).first().waitFor();
    assert.equal(await dialog.getByRole("progressbar").count(), 0, "no bars for a refused read");
    await page.screenshot({ path: `${out}/oauth-refused.png` });
    await button("Try again").click();
    await page.getByText(/Read moments ago/).first().waitFor();
    assert.equal(reads, 1, "Try again within 2 minutes sends nothing");
    assert.equal(await button("Sign in again").count(), 1);
    pass("stub: a refused usage read shows the provider's error without bars, and Try again respects the 2-minute wait");

    // Signing in again within 2 minutes saves a new token but makes no read: the old refusal
    // must not stand in for it.
    (status = { status: "pending" }), (usage = 200);
    await button("Sign in again").click();
    await dialog.getByText("Waiting for approval").waitFor();
    (files = [fixture, { ...refusedNew, updated_at: "2026-11-05T10:00:00Z" }]), (status = { status: "completed" });
    await page.evaluate(() => (window.__setHidden(true), window.__setHidden(false)));
    await dialog.getByText("Connected", { exact: true }).waitFor({ timeout: 5000 });
    await dialog.getByText("Usage not read: read under 2 minutes ago.").waitFor();
    assert.equal(reads, 1, "no read within 2 minutes");
    assert.equal(await dialog.getByRole("progressbar").count(), 0, "no bars from an older read");
    await leave();
    pass("stub: signing in again within 2 minutes says usage was not read instead of reusing the old result");

    // A usage read that fails for another reason (HTTP 500) is not a refused token.
    await connected([fixture, { ...claudeNew, name: "claude-500.json", auth_index: "claude-500", email: "five@example.invalid" }], 500);
    await dialog.getByText("Connected", { exact: true }).waitFor({ timeout: 5000 });
    await dialog.getByText(/The provider answered HTTP 500/).first().waitFor();
    await dialog.getByText("Usage read failed", { exact: true }).first().waitFor();
    assert.equal(await dialog.getByRole("progressbar").count(), 0, "no bars for a failed read");
    assert.equal(await button("Sign in again").count(), 0);
    await leave();
    pass("stub: a usage read that fails without rejecting the token says so, not \"Provider refused\"");

    // A read of the old token still in flight (here from Accounts' Check quotas) when the
    // account signs in again: its answer (401) must not be shown as the new token's result.
    let release;
    hold = { promise: new Promise((r) => (release = r)) };
    const held = { ...claudeNew, name: "claude-held.json", auth_index: "claude-held", email: "held@example.invalid" };
    (files = [fixture, held]), (usage = 401), (reads = 0);
    // Signing in again loads the new list (Accounts itself rereads only every 10 s).
    await page.evaluate(() => (location.hash = "#accounts?list=all"));
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await signIn(page, "orb-dashboard-test-only");
    await main.waitFor();
    await page.evaluate(() => (location.hash = "#accounts?list=all"));
    await main.getByText("held@example.invalid").first().waitFor({ timeout: 15_000 });
    await main.getByRole("button", { name: "Check quotas", exact: true }).click();
    for (let i = 0; i < 50 && !reads; i++) await page.waitForTimeout(100);
    assert.equal(reads, 1, "the old read is in flight");
    await connectDialog();
    (status = { status: "pending" }), (usage = 200);
    await begin("Claude");
    (files = [fixture, { ...held, updated_at: "2026-11-05T11:00:00Z" }]), (status = { status: "completed" });
    await page.evaluate(() => (window.__setHidden(true), window.__setHidden(false)));
    await dialog.getByText("Usage not read: read under 2 minutes ago.").waitFor({ timeout: 5000 });
    release();
    hold = null;
    await page.waitForTimeout(1000);
    await dialog.getByText("Connected", { exact: true }).waitFor();
    assert.equal(await dialog.getByText("Usage not read: read under 2 minutes ago.").count(), 1, "still not read after the old read lands");
    assert.equal(await dialog.getByRole("progressbar").count(), 0);
    assert.equal(reads, 1, "no second read");
    await leave();
    pass("stub: an old read still in flight across a re-sign-in is never shown as the new token's result");

    // The sign-in is found (forgotten state), then the account list fails to reload: the read
    // cannot be made, and the panel says why instead of claiming a recent read.
    (files = [fixture]), (status = { status: "pending" }), (usage = 200), (reads = 0);
    await begin("Claude");
    (files = [fixture, { ...claudeNew, name: "claude-noreload.json", auth_index: "claude-noreload", email: "noreload@example.invalid" }]),
      (status = null),
      (credsLeft = 1);
    await page.evaluate(() => (window.__setHidden(true), window.__setHidden(false)));
    await dialog.getByText("fixture: read failed").first().waitFor({ timeout: 5000 });
    assert.match(await dialog.textContent(), /Could not load accounts/);
    assert.equal(reads, 0, "no read queued");
    assert.equal(await dialog.getByText(/read under 2 minutes ago/).count(), 0);
    credsLeft = Infinity;
    pass("stub: a failed account-list reload after sign-in says the read failed, not that it was recent");
  } else if (mode === "fake") {
    for (const [provider, redirect, email] of [
      ["Claude", (s) => `http://localhost:54545/callback?code=fake-code&state=${s}`, "claude-login@example.invalid"],
      ["Codex", (s) => `http://localhost:1455/auth/callback?code=fake-code&state=${s}`, "codex-login@example.invalid"],
    ]) {
      const { href, state } = await begin(provider);
      assert.ok(href.startsWith("https://") && state, `${provider}: provider link ${href}`);
      await paste(redirect(state));
      await dialog.getByText("Connected", { exact: true }).waitFor({ timeout: 20_000 });
      await noProgressToast(`${provider} connected`);
      await page.screenshot({ path: `${out}/oauth-${provider.toLowerCase()}-connected.png` });
      await leave();
      pass(`${provider}: authorize link, pasted callback, code exchange, credential saved (${email})`);
    }
    // Devin redirects to the server's own /callback route; the pasted URL carries it there.
    {
      const { state } = await begin("Devin");
      assert.ok(state, "Devin: provider link carries a state");
      await paste(`${new URL(url).origin}/callback?code=fake-devin-code&state=${state}`);
      await dialog.getByText("Connected", { exact: true }).waitFor({ timeout: 20_000 });
      await noProgressToast("Devin connected");
      await leave();
      pass("Devin: authorize link, pasted callback to the server's /callback, code exchange, credential saved");
    }
    for (const [provider, code] of [["Kimi", "KIMI-FAKE"], ["Meta", "META-FAKE"], ["xAI", "XAI-FAKE"]]) {
      await choose(provider);
      await dialog.getByText(code).waitFor();
      if (provider === "Kimi") await page.screenshot({ path: `${out}/oauth-kimi-device-code.png` });
      await dialog.getByText("Connected", { exact: true }).waitFor({ timeout: 30_000 });
      await leave();
      pass(`${provider}: device code ${code} shown, polled to completion`);
    }
    await page.evaluate(() => (location.hash = "#accounts?list=all"));
    for (const email of ["claude-login@example.invalid", "codex-login@example.invalid", "meta-login@example.invalid", "xai-login@example.invalid"])
      await main.getByText(email).first().waitFor({ timeout: 15_000 });
    for (const provider of ["Kimi", "Devin"])
      await main.locator("tbody tr[data-account]").filter({ hasText: provider }).first().waitFor({ timeout: 15_000 });
    await page.screenshot({ path: `${out}/oauth-credentials-after.png`, fullPage: true });
    pass("all six new credentials are listed on Accounts");

    // A built-in provider this server lacks: honest message, button disabled afterwards.
    await connectDialog();
    await choose("Antigravity");
    const answered = page.getByText(/not available|doesn’t offer|does not offer/).or(dialog.getByText("Waiting for approval")).first();
    const said = await answered.textContent();
    if (said.includes("Waiting")) pass(`Antigravity sign-in is implemented here (${said.trim()})`);
    else {
      assert.equal(await way("Antigravity").isDisabled(), true);
      pass(`unimplemented provider: "${said.trim()}" and the choice is disabled`);
    }
  } else {
    const { state } = await begin("Codex");
    await paste(`http://localhost:1455/auth/callback?code=fake-code&state=${state}`);
    await dialog.getByText("Failed", { exact: true }).waitFor({ timeout: 30_000 });
    const problem = await dialog.getByText(/exchange/i).first().textContent();
    assert.ok(/exchange/i.test(problem), problem);
    await noProgressToast("Codex failed");
    await page.screenshot({ path: `${out}/oauth-codex-failed.png` });
    pass(`Codex with an unreachable token endpoint fails honestly: "${problem.trim()}"`);
    await button("Start again").click();
    await dialog.getByText("Waiting for approval").waitFor();
    await cancel();
    await noProgressToast("Codex cancelled");
    pass("Start again opens a new session; Cancel ends it; no in-progress toast remains after any end state");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
