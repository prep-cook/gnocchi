// The journeys through what the server records: the same few requests on every page that counts or
// lists them, and a key that cools down.
import assert from "node:assert/strict";
import { accessSync, constants } from "node:fs";
import { card, keyRow } from "../flows-accounts.mjs";
import { dialog, rows, shows, until } from "../flows-kit.mjs";
import { pageTitle } from "../page-title.mjs";
import { CLIENT, clientKey, go, MODEL, press, recording, relay } from "./kit.mjs";

const BROKEN = "real-model-2";
const BUSY = "real-model-3";

/** Two answered requests, a refused key's, and one that fails at the provider in each way. */
export async function makeTraffic({ ask, configure, provider }) {
  const models = [MODEL, BROKEN, BUSY].map((name) => ({ name }));
  // An answered request costs two cents.
  const price = { match: MODEL, input: 10, output: 20 };
  await configure([
    clientKey,
    relay(provider, { models }),
    { op: "set", path: "model-prices", value: [price] },
  ]);
  const statuses = [
    (await ask(CLIENT, MODEL)).status,
    (await ask(CLIENT, MODEL, { format: "claude", stream: true })).status,
    (await ask("sk-wrong", MODEL)).status,
  ];
  for (const [status, model] of [
    [500, BROKEN],
    [429, BUSY],
  ]) {
    provider.fails = status;
    statuses.push((await ask(CLIENT, model)).status);
  }
  provider.fails = 0;
  assert.deepEqual(statuses, [200, 200, 401, 500, 429]);
}

/** The texts of a row's cells, without the empty ones between them. */
const cells = async (row) =>
  (await row.locator("> *").allInnerTexts()).map((text) => text.trim()).filter(Boolean);

async function checkCost(page) {
  await go(page, "activity?tab=cost");
  await shows(page, "$0.04");
  const today = page.getByRole("table", { name: "Cost per day" }).locator("tbody tr").last();
  assert.deepEqual((await cells(today)).slice(1), ["$0.04", "3K"]);
  const only = page.getByRole("table").last().locator("tbody tr");
  for (const [by, name] of [
    ["Provider", "relay"],
    ["Client key", "tool"],
    ["Model", MODEL],
  ]) {
    await page.getByRole("radio", { name: by }).click();
    await only.filter({ hasText: name }).waitFor();
    assert.equal(await only.count(), 1);
    assert.deepEqual((await cells(only)).slice(0, 5), [name, "2", "2K", "1K", "$0.04"]);
  }
}

/**
 * Whether the server under test can keep request records: it does so under this folder alone, which
 * has to be on a mount of its own, and one server at a time holds it.
 */
function canRecord() {
  try {
    accessSync("/data/observations", constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** What the open details of an answered chat request say of its record. */
async function checkRecord(page) {
  if (!canRecord()) {
    console.log("      request records: none can be kept here, and the page says so");
    return shows(page, "This server keeps no request records");
  }
  console.log("      request records: the recorded request and answer are shown");
  const record = page.locator("pre").filter({ hasText: '"route":"/v1/chat/completions"' });
  await record.waitFor();
  const text = await record.innerText();
  // The client's request, what the provider answered, and what went back.
  for (const part of [
    '"kind":"chat_request","stream":false',
    '"outcome":"completed","reported_total":1500',
    '"status":200',
    '"kind":"delivery","terminal":"eof"',
  ])
    assert.ok(text.includes(part), `the record lacks ${part}`);
  assert.ok(!text.includes(CLIENT), "the record shows the client key");
}

async function checkLiveRequests(page) {
  await go(page, "activity?view=logs");
  await press(page, "Start");
  await until(async () => (await rows(page).count()) === 4, "the four requests");
  const list = [];
  for (const row of await rows(page).all()) list.push((await cells(row)).slice(1));
  const shown = list.map(([model, result, , input, output]) => [model, result, input, output]);
  assert.deepEqual(shown, [
    [BUSY, "Failed 429", "0", "0"],
    [BROKEN, "Failed 500", "0", "0"],
    [MODEL, "Succeeded", "1,000", "500"],
    [MODEL, "Succeeded", "1,000", "500"],
  ]);
  await rows(page).filter({ hasText: BROKEN }).getByRole("link").click();
  await page.getByRole("heading", { level: 3, name: BROKEN }).waitFor();
  await shows(page, '"message":"broken"');
  // From its record, or else from the request's error log.
  await shows(page, canRecord() ? '"terminal":"rejected","status":500' : '"upstream_status": 500');
  await press(page, "Close details");
  // The older of the two answered ones: the chat request, and the server records no Claude request.
  await rows(page).filter({ hasText: MODEL }).filter({ hasText: "Succeeded" }).last().getByRole("link").click();
  await shows(page, "In 1,000, out 500");
  await checkRecord(page);
}

export const trafficJourneys = {
  async "traffic: every page that counts or lists requests shows these, and no other"(env) {
    const { open, expects } = env;
    if (!canRecord()) expects(/^404 GET \/admin\/v0\/logs\/requests\//);
    await makeTraffic(env);
    const page = await open("overview");
    await page.getByRole("link", { name: /^OpenAI-compatible, .*4 requests, 2 failed/ }).waitFor();

    await go(page, "activity");
    const counts = page.getByRole("table", { name: "Requests and failures per 10 minutes" });
    await counts.waitFor();
    const buckets = [];
    for (const row of await counts.locator("tbody tr").all()) buckets.push(await cells(row));
    // Around the turn of ten minutes the requests stand in two of them.
    const sum = (i) => buckets.reduce((total, bucket) => total + Number(bucket[i]), 0);
    assert.deepEqual([sum(1), sum(2)], [4, 2]);

    await checkCost(page);
    await checkLiveRequests(page);

    await go(page, "activity?view=logs&tab=app");
    const asked = rows(page).filter({ hasText: '"/v1/' });
    await until(async () => (await asked.count()) === 5, "the five requests in the log");
    const lines = await asked.allInnerTexts();
    const statuses = lines.map((line) => /\b(\d{3}) \|/.exec(line)?.[1]);
    assert.deepEqual(statuses, ["429", "500", "401", "200", "200"]);

    await go(page, "activity?view=logs&tab=errors");
    await until(async () => (await rows(page).count()) === 3, "the three error logs");
    const failures = [];
    for (let i = 0; i < 3; i++) {
      await rows(page).nth(i).getByRole("link").click();
      const log = page.getByText(/"status": \d+/).first();
      failures.push(/"status": (\d+)/.exec(await log.innerText())[1]);
      await press(page, "Close details");
    }
    assert.deepEqual(failures.toSorted(), ["401", "429", "500"]);
  },

  async "traffic: the application log is cleared on the server, after a question"(env) {
    const { open, ask, configure, provider, manage } = env;
    await configure([clientKey, relay(provider)]);
    assert.equal((await ask(CLIENT, MODEL)).status, 200);
    /** How many lines of the server's log are about a client's request. */
    const logged = async () => {
      const { body } = await manage("GET", "/admin/v0/logs");
      return body.lines.filter((line) => line.includes('"/v1/')).length;
    };
    await until(async () => (await logged()) === 1, "the request in the log");
    const page = await open("activity?view=logs&tab=app");
    const asked = rows(page).filter({ hasText: '"/v1/' });
    await asked.waitFor();
    await press(page, "Clear log");
    await press(dialog(page), "Cancel");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.equal(await logged(), 1);
    await press(page, "Clear log");
    await press(dialog(page), "Clear");
    await shows(page, "Logs cleared.");
    await asked.waitFor({ state: "detached" });
    assert.equal(await logged(), 0);
  },

  async "traffic: a key that the provider slows down cools, is listed, and is reset"(env) {
    const { open, ask, configure, provider } = env;
    await configure([clientKey, relay(provider)]);
    provider.fails = 429;
    assert.equal((await ask(CLIENT, MODEL)).status, 429);
    provider.fails = 0;
    const waiting = await ask(CLIENT, MODEL);
    assert.equal(waiting.status, 429);
    assert.equal(JSON.parse(waiting.text).error.code, "model_cooldown");
    assert.equal(provider.received.length, 1);

    const page = await open("overview");
    await page.getByRole("link", { name: "Needs handling 1" }).click();
    await pageTitle(page, "Needs handling").waitFor();
    await page.locator("[role=main] li").filter({ hasText: "relay" }).waitFor();

    await go(page, "accounts");
    const row = keyRow(card(page, "OpenAI-compatible"), "relay");
    await row.getByRole("link", { name: "relay", exact: true }).click();
    await press(page, "Reset cooldown");
    await press(dialog(page), "Reset cooldown");
    await shows(page, "Cooldown cleared");
    assert.equal((await ask(CLIENT, MODEL)).status, 200);
  },
};
for (const journey of Object.values(trafficJourneys)) journey.config = recording;
// It reads a request's record, which only the one server that holds /data/observations has.
trafficJourneys["traffic: every page that counts or lists requests shows these, and no other"].isAlone = true;
