// Dashboard quota and batch regression checks on Accounts. Management responses are fake; no
// provider is called.
// Usage: CHROME_PATH=... node scripts/quota-check.mjs [dashboard-url] [capture-dir]
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { signIn as connect } from "./sign-in.mjs";

const url = process.argv[2] || "http://127.0.0.1:5173";
const output = process.argv[3] && resolve(process.argv[3]);
if (output) mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })).newPage();
const main = page.getByRole("main");
const evaluate = (js) => page.evaluate(js);
const settle = () => page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
// A check runs in the background; wait until its button reads as idle again.
const idle = () => page.waitForFunction(() => ![...document.querySelectorAll("[role=main] button")].some((b) => b.textContent.startsWith("Checking")));
const click = async (name) => {
  await page.getByRole("button", { name, exact: true }).click();
  await idle();
};
// Each account is checked at most once every 2 minutes; move the fixture's clock past that.
const later = () => evaluate("window.quotaFixture.now += 180000");
const shot = (name) => output && page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
// The list rows' bars (not the open panel's full list).
const meters = () => main.locator("tbody").getByRole("progressbar").evaluateAll((bars) => bars.map((e) => Number(e.getAttribute("aria-valuenow"))));
const text = () => main.textContent();
const row = (name) => main.locator("tbody tr[data-account]", { has: page.getByRole("checkbox", { name: `Select ${name}`, exact: true }) });
const panel = (name) => page.getByRole("group", { name: `Details of ${name}` });
// One account's panel is open at a time; Enter on a row opens it and would close it again.
const open = async (name) => {
  if (!(await panel(name).count())) await row(name).press("Enter");
  await panel(name).waitFor();
  return panel(name);
};
// A failed read is explained in the account's panel.
const rowErrors = async () => {
  const out = [];
  for (const name of ["claude-setup.json", "codex.json"]) {
    const shown = await (await open(name)).innerText();
    out.push(...shown.split("\n").filter((line) => line.startsWith("Usage read failed: ")));
  }
  return out;
};
// The panel's "Quota read" age. The page's clock ticks every second while a panel is open, so wait.
const quotaRead = async (name, age) => (await open(name)).getByText(age, { exact: true }).waitFor({ timeout: 15_000 });
const signIn = async () => {
  await connect(page, "quota-test-only");
  await main.waitFor();
  await page.evaluate(() => (location.hash = "#accounts?list=all"));
  await row("claude-setup.json").waitFor();
};
// A batch that reaches unselected accounts, and every delete, asks first.
const batch = async (name, confirm) => {
  await page.getByRole("toolbar", { name: "Selected accounts" }).getByRole("button", { name, exact: true }).click();
  if (confirm) await page.getByRole("alertdialog").getByRole("button", { name: confirm, exact: true }).click();
};
const failures = [];

try {
  await page.goto(url);
  await evaluate(`(()=>{
    window.quotaFixture = {
      status: 200, used: 37, calls: 0, hold: false, batches: [], refreshed: [], now: Date.parse('2026-10-31T12:01:00Z'),
      files: [
        {id:'claude-setup.json', name:'claude-setup.json', auth_index:'claude-test', type:'claude', status:'active', success:1},
        {id:'codex.json', name:'codex.json', auth_index:'codex-test', type:'codex', status:'active', success:1, quota:{observed_at:'2026-10-31T12:00:00Z', signals:{'x-codex-primary-used-percent':'24','x-codex-primary-window-minutes':'300'}}}
      ]
    };
    Date.now = () => window.quotaFixture.now;
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const path = new URL(input, location.href).pathname;
      if (!path.includes('/admin/v0/')) return original(input, init);
      const f = window.quotaFixture;
      let body;
      if (/\\/credentials\\/[^/]+\\/models$/.test(path)) return new Response(JSON.stringify({models:[]}), {headers:{'Content-Type':'application/json'}});
      // As the server: GET answers 401 until a POST has made a session.
      if (path.endsWith('/admin/v0/session')) {
        const method = init?.method || 'GET';
        if (method !== 'GET') f.signedIn = method === 'POST';
        return new Response(null, {status: f.signedIn || method === 'DELETE' ? 204 : 401});
      }
      const json = (b, status = 200) => new Response(JSON.stringify(b), {status, headers:{'Content-Type':'application/json','X-Ck-Commit':'fixture'}});
      const refused = (status, detail) => json({errors:[{code:'fixture', detail}]}, status);
      const id = path.match(/\\/credentials\\/([^/]+)/)?.[1];
      const one = id && f.files.find((x) => x.id === decodeURIComponent(id));
      const sent = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : {};
      if (path.endsWith('/admin/v0/config/effective')) body = {};
      else if (path.endsWith('/credentials/batch')) {
        // As batch.rs: all or nothing. The first request fails without changing anything.
        const {deletions = [], updates = []} = sent;
        f.batches.push([...deletions, ...updates].map((x) => x.id).sort());
        if (!f.failedOnce) return (f.failedOnce = true), refused(500, 'source busy');
        if (f.stale) return (f.stale = false), refused(412, 'the credential has changed');
        const files = (items) => items.map((x) => f.files.find((y) => y.id === x.id).name);
        const gone = files(deletions);
        f.files = f.files.filter((x) => !gone.includes(x.name));
        updates.forEach((x, i) => f.files.filter((y) => y.name === files(updates)[i]).forEach((y) => (y.disabled = x.disabled)));
        // The change lands, then the account list stops answering.
        if (f.listDownAfterBatch) f.listDown = true;
        body = {deleted: deletions.length, updated: updates.length};
      } else if (one && path.endsWith('/refresh')) {
        f.refreshed.push(one.auth_index);
        if (one.auth_index === 'codex-test') return refused(409, 'refresh refused');
        body = one;
      } else if (path.endsWith('/credentials')) {
        if (f.listDown) return refused(500, 'list unavailable');
        body = {credentials:f.files, links:[]};
      }
      else if (path.endsWith('/admin/v0/probes')) {
        f.calls++;
        // A held request answers only once the test releases it.
        if (f.hold) await new Promise((r) => (f.release = r));
        const request = JSON.parse(init.body);
        body = {status_code:f.status, body:JSON.stringify(request.auth_index === 'claude-test' ? {five_hour:{utilization:f.used}} : {rate_limit:{primary_window:{used_percent:f.used}}})};
      } else if (path.endsWith('/usage/upstream-keys')) body = { upstream_keys: [], links: [] };
      else throw new Error('Unexpected management request: '+path);
      return new Response(JSON.stringify(body), {headers:{'Content-Type':'application/json','X-Ck-Commit':'fixture'}});
    };
    return true;
  })()`);
  await signIn();
  assert.equal(await evaluate("window.quotaFixture.calls"), 0, "no automatic quota checks");
  assert.deepEqual(await meters(), [24]);
  await click("Check quotas");
  assert.deepEqual(await meters(), [37, 37]);
  await quotaRead("claude-setup.json", "Checked just now");
  await shot("quota-success");

  await evaluate("window.quotaFixture.status = 403; window.quotaFixture.now += 600000");
  await click("Check quotas");
  assert.deepEqual(await meters(), [37, 37], "failed checks retain the last successful windows");
  // A failed check does not update the observation time.
  await quotaRead("claude-setup.json", "Checked 10m ago");
  const [advice] = await rowErrors();
  assert.match(advice, /Setup tokens/);
  assert.match(advice, /OAuth/);
  assert.doesNotMatch(advice, /Refresh the token/);
  await shot("quota-live-failed");
  console.log("PASS failed checks keep last live limits and their timestamp, alongside scope-aware advice");

  // A first failed check must fall back to passive data, not just retained live data.
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await signIn();
  await later();
  await click("Check quotas");
  assert.deepEqual(await meters(), [24], "passive limits survive a failed first check");
  // A passive reading is only its age, never "Checked".
  await quotaRead("codex.json", /^1\dm ago$/);
  await quotaRead("claude-setup.json", "Never read");
  assert.equal((await rowErrors()).length, 2);
  await shot("quota-passive-failed");
  await evaluate("window.quotaFixture.files[1].quota.signals['x-codex-primary-used-percent']='41'");
  await main.locator("tbody").getByRole("progressbar").and(main.locator('[aria-valuenow="41"]')).waitFor({ timeout: 15_000 });
  await settle();
  assert.deepEqual(await meters(), [41], "new passive observations are still shown after a failed check");
  console.log("PASS first failure preserves passive limits, newer observations and both errors; never labels them checked");

  await evaluate("window.quotaFixture.status = 200; window.quotaFixture.used = 62");
  await later();
  await click("Check quotas");
  assert.deepEqual(await meters(), [62, 62]);
  assert.deepEqual(await rowErrors(), []);
  await quotaRead("claude-setup.json", "Checked just now");
  console.log("PASS successful retry replaces old limits and clears the errors");

  // Within 2 minutes the same accounts are not asked again.
  const calls = await evaluate("window.quotaFixture.calls");
  await click("Check quotas");
  assert.equal(await evaluate("window.quotaFixture.calls"), calls, "no second check within 2 minutes");
  console.log("PASS a second check within 2 minutes sends nothing");

  for (const status of [401, 500]) {
    await evaluate(`window.quotaFixture.status = ${status}`);
    await later();
    await click("Check quotas");
    assert.deepEqual(await meters(), [62, 62]);
    assert.match((await rowErrors())[0], status === 401 ? /Refresh the token/ : /Try again later/);
  }
  console.log("PASS non-scope failures keep their existing advice without erasing limits");

  // The panel's Check quota waits 2 minutes, then comes back by itself.
  await evaluate("window.quotaFixture.status = 200");
  await later();
  const check = (name, disabled = false) => panel("codex.json").getByRole("button", { name, exact: typeof name === "string", disabled });
  await check("Check quota").waitFor({ timeout: 15_000 });
  const before = await evaluate("window.quotaFixture.calls");
  await check("Check quota").click();
  assert.equal(await evaluate("window.quotaFixture.calls"), before + 1);
  // The fixture's clock stands still between steps; move it so the page's 10 s tick sees time pass.
  await evaluate("window.quotaFixture.now += 1000");
  await check(/^Checked; again in/, true).waitFor({ timeout: 15_000 });
  await later();
  await check("Check quota").waitFor({ timeout: 15_000 });
  console.log("PASS the panel's Check quota is disabled for 2 minutes and re-enables by itself");

  // The 2-minute wait counts from when a request is sent, not when it was queued, and a
  // queued account cannot be queued again from its drawer.
  await later();
  const start = await evaluate("window.quotaFixture.calls");
  await evaluate("window.quotaFixture.hold = true");
  await page.getByRole("button", { name: "Check quotas", exact: true }).click();
  await page.waitForFunction((n) => window.quotaFixture.calls === n + 1 && window.quotaFixture.release, start);
  // The open panel is codex.json's, waiting behind claude-setup.json.
  // It stays pressable; pressing it must add nothing, which the count below proves.
  await check("Queued").click();
  await evaluate("window.quotaFixture.now += 90000; window.quotaFixture.release()");
  await page.waitForFunction((n) => window.quotaFixture.calls === n + 2, start);
  await check("Checking…", true).waitFor({ timeout: 15_000 });
  await evaluate("window.quotaFixture.hold = false; window.quotaFixture.release()");
  await idle();
  assert.equal(await evaluate("window.quotaFixture.calls"), start + 2, "the panel adds nothing to a queued check");
  await evaluate("window.quotaFixture.now += 40000");
  await click("Check quotas");
  assert.equal(await evaluate("window.quotaFixture.calls"), start + 3, "only the account sent 130 s ago is due; the one sent 40 s ago waits");
  console.log("PASS the 2-minute wait starts when the request is sent, a queued account is not queued twice, and the panel says Queued, then Checking");

  // An account disabled while it waits in line is not read.
  await later();
  const start2 = await evaluate("window.quotaFixture.calls");
  await evaluate("window.quotaFixture.hold = true");
  await page.getByRole("button", { name: "Check quotas", exact: true }).click();
  await page.waitForFunction((n) => window.quotaFixture.calls === n + 1 && window.quotaFixture.release, start2);
  await evaluate("window.quotaFixture.files[1].disabled = true");
  await row("codex.json").getByText("Disabled").first().waitFor({ timeout: 15_000 });
  await evaluate("window.quotaFixture.hold = false; window.quotaFixture.release()");
  await idle();
  assert.equal(await evaluate("window.quotaFixture.calls"), start2 + 1, "the account disabled while queued is not read");
  await evaluate("window.quotaFixture.files[1].disabled = false");
  await row("codex.json").getByText("Disabled").first().waitFor({ state: "detached", timeout: 15_000 });
  console.log("PASS an account disabled while queued is skipped when its turn comes");

  // Batches: a shared file is one unit and every account it holds is named; failures do not
  // stop the rest.
  await evaluate(`window.quotaFixture.files.push(
    {id:'multi.json', name:'multi.json', auth_index:'multi-a', type:'gemini-cli', email:'one@example.com', status:'active'},
    {id:'multi-b', name:'multi.json', auth_index:'multi-b', type:'gemini-cli', email:'two@example.com', status:'active'},
    {id:'kimi.json', name:'kimi.json', auth_index:'kimi-test', type:'kimi', status:'active'})`);
  const all = main.getByRole("checkbox", { name: "Select all shown" });
  const one = main.getByRole("checkbox", { name: "Select one@example.com", exact: true });
  await one.waitFor({ timeout: 15_000 });
  await one.check();
  assert.match(await text(), /1 selected.*Actions also reach two@example\.com, in the same files/);
  assert.equal(await all.evaluate((e) => e.indeterminate), true);
  // The first request fails and changes nothing; the next one switches the whole file.
  await batch("Disable 2", "Disable");
  await page.getByText("source busy").first().waitFor();
  assert.equal(await one.isChecked(), true);
  await batch("Disable 2", "Disable");
  await page.getByText("2 accounts disabled").first().waitFor();
  await row("one@example.com").getByText("Disabled").first().waitFor();
  await row("two@example.com").getByText("Disabled").first().waitFor();
  await batch("Enable 2", "Enable");
  await page.getByText("2 accounts enabled").first().waitFor();
  assert.deepEqual(await evaluate("window.quotaFixture.batches"), [["multi.json"], ["multi.json"], ["multi.json"]]);
  console.log("PASS a status change on a shared file reaches and names every account, one request switching the file");

  // The batch succeeds but the reread fails: the success the server answered still stands.
  await evaluate("window.quotaFixture.listDownAfterBatch = true");
  await batch("Disable 2", "Disable");
  await page.getByText("2 accounts disabled").first().waitFor();
  await main.getByText("list unavailable").first().waitFor({ timeout: 15_000 });
  await evaluate("window.quotaFixture.listDownAfterBatch = window.quotaFixture.listDown = false; window.quotaFixture.files.filter((x) => x.name === 'multi.json').forEach((x) => (x.disabled = false))");
  await row("two@example.com").getByText("Disabled").first().waitFor({ state: "detached", timeout: 15_000 });
  console.log("PASS a status batch whose reread fails reports the server's answer and that the list did not load");

  await all.check();
  assert.equal(await all.evaluate((e) => e.indeterminate), false);
  await batch("Refresh tokens for 4 files");
  await page.getByText("Tokens refreshed for 3 files. 1 failed: codex.json (refresh refused)").first().waitFor();
  assert.deepEqual((await evaluate("window.quotaFixture.refreshed")).sort(), ["claude-test", "codex-test", "kimi-test", "multi-a"]);
  console.log("PASS a batch refresh goes on past a failure, once per file, and names what failed");

  // A stale refusal deletes nothing and keeps the selection; the next press deletes all.
  await evaluate("window.quotaFixture.batches = []; window.quotaFixture.stale = true");
  await batch("Delete 5…", "Delete");
  await page.getByText("the credential has changed").first().waitFor();
  assert.equal(await evaluate("window.quotaFixture.files.length"), 5);
  await main.getByRole("checkbox", { name: "Select codex.json" }).click();
  await batch("Delete 4…", "Delete");
  await page.getByText("3 files deleted").first().waitFor();
  const [refused, done] = await evaluate("window.quotaFixture.batches");
  assert.deepEqual(refused, ["claude-setup.json", "codex.json", "kimi.json", "multi.json"]);
  assert.deepEqual(done, ["claude-setup.json", "kimi.json", "multi.json"]);
  console.log("PASS a batch delete names each file once and deletes all of them or none");
  await page.setViewportSize({ width: 390, height: 844 });
  await settle();
  assert.equal(await evaluate("document.documentElement.scrollWidth > innerWidth"), false);
  await shot("quota-narrow-failed");
  console.log("PASS 390px Chromium: errors and retained limits have no horizontal overflow");
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
