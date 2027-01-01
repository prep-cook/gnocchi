// The flows of flows-check.mjs on the limits of each provider's account, with and without a check, and
// on Claude's usage resets. The mock's cases are in tools/mock/claudeUsage.mjs, codexCredits.mjs and
// reportedQuota.mjs.
import assert from "node:assert/strict";
import { askReset, asked, button, closed, details, isOff } from "./flows-credits.mjs";
import { shows, writes } from "./flows-kit.mjs";

/** The details of `name` once a quota check has ended, and what was sent since they opened. */
async function checked(open, provider, name) {
  const { page, row } = await details(open, name, undefined, provider);
  const sent = writes(page);
  assert.equal(sent.length, 0, "asked without a press");
  await button(page, "Check quota").click();
  // The row's own button also names the account, after a colon.
  await page.getByRole("button", { name: /^Checked; again in [^:]+$/ }).waitFor();
  return { page, row, sent };
}

/** The windows under a group's name, each as its label and percent. */
const windowsOf = async (page, group) => {
  const bars = page.getByRole("group", { name: group, exact: true }).getByRole("progressbar");
  await bars.first().waitFor();
  return bars.evaluateAll((all) => all.map((bar) => Number(bar.getAttribute("aria-valuenow"))));
};

const RESET = "/reset_rate_limits";
const redeemed = (sent) => asked(sent, RESET).map(({ data }) => JSON.parse(data));

export const quotaFlows = {
  async "the overview shows what the server read of an account, without a check"({ open }) {
    const page = await open("overview");
    const sent = writes(page);
    // The mean of each provider's accounts.
    for (const [provider, left] of [
      ["Antigravity", "46%"],
      ["Kimi", "51%"],
      ["Kimi (kimi.ai)", "58%"],
      ["xAI", "36%"],
    ]) {
      const title = page.getByRole("heading", { name: provider, exact: true });
      const tile = title.locator("xpath=ancestor::*[.//*[@role='progressbar']][1]");
      await tile.getByText(left, { exact: true }).waitFor();
    }
    assert.equal(sent.length, 0);
  },

  async "an Antigravity account shows its plan and the limits of each group; a check reads them anew"({
    open,
  }) {
    const name = "ag-main@studio.example";
    const { page, row } = await details(open, name, undefined, "Antigravity");
    await shows(page, "Google AI Pro");
    assert.deepEqual(await windowsOf(page, "Gemini models"), [82, 46]);
    // The other window came without a number, and says none.
    assert.deepEqual(await windowsOf(page, "Claude and GPT models"), [100]);
    await row.getByText("46%", { exact: true }).waitFor();
    const sent = writes(page);
    await button(page, "Check quota").click();
    await row.getByText("43%", { exact: true }).waitFor();
    assert.deepEqual(await windowsOf(page, "Gemini models"), [79, 43]);
    assert.deepEqual(
      sent.map(({ line }) => line.replace(/credentials\/[^/]+/, "credentials/{id}")),
      ["POST /admin/v0/credentials/{id}/quota/fetch"],
    );
  },

  async "after a check of a kimi.ai account the list is read again at once"({ open }) {
    const name = "kimi-global@studio.example";
    const { page, row } = await details(open, name, undefined, "Kimi (kimi.ai)");
    await row.getByText("58%", { exact: true }).waitFor();
    const lines = [];
    page.on("request", (request) => {
      const end = /\/(credentials|quota\/fetch)$/.exec(new URL(request.url()).pathname);
      if (end) lines.push(end[1]);
    });
    await button(page, "Check quota").click();
    await page.getByRole("button", { name: /^Checked; again in [^:]+$/ }).waitFor();
    // Not left to the poll of every 10 s, which would bring the number as well.
    assert.equal(lines[lines.indexOf("quota/fetch") + 1], "credentials");
    await row.getByText("55%", { exact: true }).waitFor();
  },

  async "the details offer no quota check where nothing can read the quota"({ open }) {
    const name = "vertex-prod@studio-402117.example";
    const { page } = await details(open, name, undefined, "Vertex");
    await button(page, "Renew token").waitFor();
    assert.equal(await page.getByRole("button", { name: /^Check quota/ }).count(), 0);
  },

  async "a check that the server could not make says why beside the last limits"({ open }) {
    for (const [provider, name, left, why] of [
      ["Antigravity", "ag-second@workshop.example", "46%", /could not read the quota from the/],
      ["xAI", "grok-02@workshop.example", "9%", /rejected the account's token\. Renew the token/],
      ["Kimi", "kimi-02@workshop.example", "38%", /The provider answered HTTP 503\. Try again/],
    ]) {
      const { page, row, sent } = await checked(open, provider, name);
      await shows(page, why);
      await row.getByText(left, { exact: true }).waitFor();
      assert.equal(sent.length, 1, name);
    }
  },

  async "an xAI account shows its plan, its weekly and monthly limit and the money"({ open }) {
    const name = "grok-eval@studio.example";
    const { page, row } = await details(open, name, undefined, "xAI");
    await shows(page, /^SuperGrok$/);
    // Percent left; each has its reset under it, the month's also the money.
    for (const [name, left] of [
      ["Weekly limit", 62],
      ["Monthly limit", 72.5],
    ]) {
      const bar = page.getByRole("progressbar", { name, exact: true });
      assert.equal(Number(await bar.getAttribute("aria-valuenow")), left, name);
    }
    await shows(page, /^\$41\.20 of \$150\.00 · Resets in \d+ ?d/);
    await row.getByText("62%", { exact: true }).waitFor();
  },

  async "a Codex account shows its further limits and its subscription, its row the main ones"({
    open,
  }) {
    const { page, row } = await checked(open, "Codex", "docs-bot@studio.example");
    await shows(page, /^Subscription until /);
    assert.deepEqual(await windowsOf(page, "Code review"), [88]);
    assert.deepEqual(await windowsOf(page, "gpt-5-codex-mini"), [0]);
    await row.getByText("49%", { exact: true }).waitFor();
    assert.equal(await row.getByText("+credits", { exact: true }).count(), 0);
  },

  async "a Claude account shows its plan; a reset ends the cooldown and checks again"({ open }) {
    const name = "build-agents@studio.example";
    const { page, row, sent } = await checked(open, "Claude", name);
    await shows(page, "Max 20x");
    assert.equal(sent.length, 3);
    const question = await askReset(page, name);
    await question.getByText(/uses up the reset that expires .+ cannot be undone/).waitFor();
    await button(question, "Reset usage").click();
    await closed(page);
    await button(page, "Reset usage (none available)").waitFor();
    await row.getByText(/^Ready/).waitFor();
    await row.getByText("100%", { exact: true }).waitFor();
    assert.equal(redeemed(sent).length, 1);
    assert.equal(sent.filter(({ line }) => line.endsWith("/cooldown/reset")).length, 1);
  },

  async "a Claude reset with nothing to reset uses none, and stays"({ open }) {
    const name = "review@studio.example";
    const { page, sent } = await checked(open, "Claude", name);
    await shows(page, "Team");
    await button(await askReset(page, name), "Reset usage").click();
    await shows(page, "There is no used limit to reset. No reset was used.");
    await shows(page, /^2 available, next expires /);
    assert.equal(sent.filter(({ line }) => line.endsWith("/cooldown/reset")).length, 0);
  },

  async "one use of a grant that holds two leaves one, also when the check then fails"({ open }) {
    const name = "build-agents@studio.example";
    const { page } = await details(open, name, undefined, "Claude");
    let isUsed = false;
    await page.route("**/admin/v0/probes", async (route) => {
      const { url } = JSON.parse(route.request().postData());
      const response = await route.fetch();
      const probe = await response.json();
      const body = probe.body.replace('"resets_left":1', '"resets_left":2');
      const status_code = isUsed ? 500 : probe.status_code;
      isUsed ||= url.endsWith(RESET);
      await route.fulfill({ response, json: { ...probe, status_code, body } });
    });
    await button(page, "Check quota").click();
    await shows(page, /^2 available, next expires /);
    await button(await askReset(page, name), "Reset usage").click();
    await closed(page);
    await shows(page, /^Usage read failed/);
    await shows(page, /^1 available, next expires /);
    assert.equal(await isOff(button(page, "Reset usage")), false);
  },

  async "a Claude reset whose answer was lost is tried again as the same request"({ open }) {
    const name = "oskar@studio.example";
    const { page, sent } = await checked(open, "Claude", name);
    const question = await askReset(page, name);
    await button(question, "Reset usage").click();
    await question.getByText(/^It is not known whether the reset was carried out/).waitFor();
    await button(question, "Retry").click();
    await closed(page);
    await page.getByText("Usage reset", { exact: true }).first().waitFor();
    const [first, second, ...more] = redeemed(sent);
    assert.deepEqual(second, first);
    assert.equal(more.length, 0);
  },

  async "Claude resets that all wait by now are not offered, and the action says what for"({ open }) {
    const name = "build-agents@studio.example";
    const { page, sent } = await checked(open, "Claude", name);
    await page.route("**/admin/v0/probes", async (route) => {
      const response = await route.fetch();
      const probe = await response.json();
      const body = probe.body.replace('"at_limit":true', '"at_limit":false');
      await route.fulfill({ response, json: { ...probe, body } });
    });
    const question = await askReset(page, name);
    await question.getByText("No usage reset is available.", { exact: true }).waitFor();
    for (const label of ["Retry", "Reset usage", "Cancel"])
      assert.equal(await button(question, label).count(), 0, label);
    // The other one is the cross.
    await button(question, "Close").last().click();
    await closed(page);
    assert.ok(await isOff(button(page, "Reset usage (only once a limit is reached)")));
    assert.equal(redeemed(sent).length, 0);
  },

  async "phone: the date a reset expires stands on one line in Chinese"({ open }) {
    const name = "amelie@studio.example";
    const page = await open(`accounts?q=${encodeURIComponent(name)}`, { phone: true });
    await page.getByRole("button", { name: "Language", exact: true }).click();
    await page.getByText("繁體中文", { exact: true }).click();
    await page.getByRole("button", { name: `${name} 的操作` }).click();
    await page.getByRole("menuitem", { name: "檢查額度", exact: true }).click();
    await page.getByRole("link", { name }).click();
    const date = page.getByText(/^\d+年\d+月\d+日 \S+$/).first();
    await date.waitFor();
    const lines = await date.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map(({ top }) => top)).size;
    });
    assert.equal(lines, 1);
  },

  async "a Claude reset says why it is off; an unknown answer adds no plan and no resets"({ open }) {
    const waiting = await checked(open, "Claude", "maya.lindqvist@studio.example");
    const label = "Reset usage (only once a limit is reached)";
    assert.ok(await isOff(button(waiting.page, label)));
    const refused = await checked(open, "Claude", "night-jobs@studio.example");
    const unknown = await checked(open, "Claude", "li.weiming@workshop.example");
    for (const { page } of [refused, unknown]) {
      assert.equal(await page.getByText("Plan", { exact: true }).count(), 0);
      assert.equal(await page.getByText("Usage resets", { exact: true }).count(), 0);
      assert.ok(await isOff(button(page, "Reset usage (not reported by the provider)")));
      assert.equal(await page.getByText(/^Usage read failed/).count(), 0);
    }
  },

  async "a failed check keeps the last limits and says what helps, until one works again"({ open }) {
    const options = { prepare: (p) => p.clock.install() };
    const { page, row } = await details(open, "review@studio.example", options, "Claude");
    let status = 200;
    await page.route("**/admin/v0/probes", async (route) => {
      const response = await route.fetch();
      const probe = await response.json();
      await route.fulfill({ response, json: { ...probe, status_code: status } });
    });
    const check = async () => {
      await button(page, "Check quota").click();
      await page.getByRole("button", { name: /^Checked; again in [^:]+$/ }).waitFor();
    };
    const left = () => row.getByText(/^\d+%$/).first().innerText();
    await check();
    const before = await left();
    for (const [refused, advice] of [
      [403, /Setup tokens cannot read usage; connect with OAuth instead/],
      [401, /Renew the token, or connect the account again/],
      [500, /The provider answered HTTP 500\. Try again later/],
    ]) {
      status = refused;
      // The button comes back by itself once two minutes are over.
      await page.clock.fastForward("02:01");
      await check();
      await shows(page, advice);
      assert.equal(await left(), before);
    }
    status = 200;
    await page.clock.fastForward("02:01");
    await check();
    assert.equal(await page.getByText(/^Usage read failed/).count(), 0);
    assert.equal(await left(), before);
  },
};
for (const flow of Object.values(quotaFlows)) flow.mock = ["--scenario", "cases"];
