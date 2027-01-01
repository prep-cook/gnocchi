// What the journeys share: the server and the provider of one journey, the watch over what its pages
// report, and the steps several journeys take.
import assert from "node:assert/strict";
import { dialog, open, rows, until, visit } from "../flows-kit.mjs";
import { pageTitle } from "../page-title.mjs";
import { signIn } from "../sign-in.mjs";
import { startProvider } from "./provider.mjs";
import { ask, configure, KEY, listed, manage, startCooker } from "./server.mjs";

/** The steps left out because the server is older than what they need. */
export const skipped = [];
const isOlder = (version, needed) => {
  const [[a, b], [c, d]] = [version, needed].map((text) => text.split(".").map(Number));
  return a < c || (a === c && b < d);
};

/**
 * Collects the faults a page reports: errors in its console, uncaught ones, requests that got no
 * answer, and answers of the server that say a request failed.
 */
function watch(page, faults) {
  page.on("console", (message) => {
    if (message.type() === "error") faults.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => faults.push(`page: ${error.message}`));
  page.on("requestfailed", (request) => {
    const { errorText } = request.failure();
    // What the page cancelled itself.
    if (errorText === "net::ERR_ABORTED") return;
    const { pathname } = new URL(request.url());
    faults.push(`no answer ${request.method()} ${pathname}: ${errorText}`);
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const { pathname } = new URL(response.url());
    faults.push(`${response.status()} ${response.request().method()} ${pathname}`);
  });
}

/** The console repeats an answer without its method, and the answer is listed by itself. */
function isRepeat(fault, faults) {
  const status = /^console: Failed to load resource: .* status of (\d+)/.exec(fault)?.[1];
  return status !== undefined && faults.some((other) => other.startsWith(`${status} `));
}

/** Fails on a fault that the journey did not expect, and on an expected one that did not come. */
function judge(faults, expected) {
  const rest = faults.filter(
    (fault) => !isRepeat(fault, faults) && !expected.some((pattern) => pattern.test(fault)),
  );
  assert.deepEqual(rest, [], "the pages reported faults");
  const missing = expected.filter((pattern) => !faults.some((fault) => pattern.test(fault)));
  assert.deepEqual(missing.map(String), [], "these faults were expected and did not come");
}

/** Starts what one journey needs, its server with the sections in `flow.config`; for `runFlows`. */
export async function serveJourney({ browser, base, port, flow }) {
  const provider = await startProvider();
  const { origin, folder, close } = await startCooker(port, flow.config).catch((error) => {
    provider.close();
    throw error;
  });
  const faults = [];
  const expected = [];
  const prepare = (page) => watch(page, faults);
  const env = {
    base,
    origin,
    folder,
    provider,
    open: (hash, options) => open(browser, base, hash, { key: KEY, prepare, ...options }),
    visit: (hash, options) => visit(browser, base, hash, { prepare, ...options }),
    watch: prepare,
    key: KEY,
    async signIn(page) {
      await signIn(page, KEY);
      await pageTitle(page).waitFor();
    },
    /** Names a fault that belongs to the journey, such as the 401 of a wrong key. */
    expects: (pattern) => expected.push(pattern),
    manage: (...request) => manage(origin, ...request),
    configure: (ops) => configure(origin, ops),
    ask: (...request) => ask(origin, ...request),
    listed: (key) => listed(origin, key),
    /** Uploads the file of the account `name` past the page, for a journey about something else. */
    async addAccount(name) {
      const files = new FormData();
      const text = JSON.stringify(accountFile(provider, name));
      files.append("file", new Blob([text], { type: "application/json" }), `${name}.json`);
      const isNew = { "If-None-Match": "*" };
      const { status } = await manage(origin, "POST", "/admin/v0/credentials", files, isNew);
      assert.equal(status, 200);
    },
    /** Takes a step that needs the API version `version`, or notes that it was left out. */
    async since(version, name, step) {
      const { body } = await manage(origin, "GET", "/admin");
      const running = body.versions.at(-1).version;
      if (isOlder(running, version)) skipped.push(`${name} (needs API ${version}, has ${running})`);
      else await step();
    },
  };
  return {
    env,
    check: () => judge(faults, expected),
    close: () => (provider.close(), close()),
  };
}

export const CLIENT = "sk-client-0123456789";
export const MODEL = "real-model";
export const HELLO = "Hello from the provider";

/** The client key that the journeys not about client keys send. */
export const clientKey = {
  op: "put",
  kind: "client-key",
  id: "tool",
  description: "tool",
  spec: { key: CLIENT },
};

/** A key group that reaches the provider. */
export const relay = (provider, changes) => ({
  op: "set",
  path: "api-keys/openai-compatibility",
  value: [
    {
      name: "relay",
      "base-url": `${provider.url}/v1`,
      models: [{ name: MODEL }],
      keys: [{ "api-key": "provider-key-1" }],
      ...changes,
    },
  ],
});

/** An account of Kimi's: the file of that kind may name an address, here the journey's provider. */
export const accountFile = (provider, name) => ({
  type: "kimi",
  email: `${name}@example.invalid`,
  access_token: `token-${name}`,
  base_url: `${provider.url}/v1`,
  expired: "2030-01-01T00:00:00Z",
});
/** A model that account serves. */
export const ACCOUNT_MODEL = "kimi-k2";

/** All that the server can record of its requests, on from its start. */
export const recording = {
  observability: {
    usage: { "usage-statistics-enabled": true },
    logs: { "request-log": true, "logging-to-file": true },
  },
};

/** The key a request brought to the provider, in the header of its format. */
export const keyOf = ({ headers }) =>
  headers["x-goog-api-key"] ?? headers["x-api-key"] ?? headers.authorization?.slice(7);

export const gone = (page) => page.locator("dialog[open]").waitFor({ state: "detached" });
export const press = (scope, name) => scope.getByRole("button", { name, exact: true }).click();
export const textbox = (scope, name) => scope.getByRole("textbox", { name, exact: true });
/** Opens another page of the signed-in dashboard. */
export const go = (page, hash) => page.evaluate((to) => (location.hash = to), `#${hash}`);

/** Waits until the Models page lists `model` under `heading`, such as "Available". */
export const listedUnder = (page, heading, model) =>
  until(async () => {
    const texts = await rows(page).allInnerTexts();
    const at = texts.findIndex((text) => text.startsWith(model));
    const above = texts.slice(0, at).findLast((text) => /\(\d+\)\s*$/.test(text));
    return at > 0 && above?.startsWith(`${heading} (`);
  }, `${model} under ${heading}`);

/** Chooses an option of the selector `name` in the dialog on top. */
export async function choose(page, name, option) {
  await dialog(page).getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Saves what was changed in Settings. */
export async function saveSettings(page) {
  await press(page, "Save changes");
  // Not by the toast: that of an earlier save may still stand.
  const answered = page.waitForResponse((response) => response.url().endsWith("/config/apply"));
  await dialog(page).getByRole("button", { name: /^Save \d+ changes?$/ }).click();
  assert.equal((await answered).status(), 200);
  await page.getByRole("button", { name: "Save changes" }).waitFor({ state: "detached" });
}
