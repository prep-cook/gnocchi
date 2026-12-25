// Management refuses requests that another web site started, in a real browser. Disposable
// servers only: the check changes `management.allowed-hosts` and empties it at the end.
//
//   <base-url>       a server on 127.0.0.1, with the dashboard and an empty `management.allowed-hosts`.
//   <management-key> its management key.
//
// The browser resolves three made-up names to 127.0.0.1: `evil.example` and `panel.example` serve
// a blank page of their own, and `rebind.example` is the server under another name, as in DNS
// rebinding. The pages send the right key, so an answer other than 403 is a real hole; twenty of
// each would ban loopback if they counted, and the plain requests in between show it is not.
//
// Usage: CHROME_PATH=... node scripts/cross-site-check.mjs <base-url> <management-key>
import { assertPrivateCredentialStore } from "./private-credential-store.mjs";
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import assert from "node:assert/strict";

const [base, secret] = process.argv.slice(2);
assert.ok(base && secret, "usage: cross-site-check.mjs <base-url> <management-key>");
const server = new URL(base);
assert.equal(server.hostname, "127.0.0.1", "the server must be on 127.0.0.1");
await assertPrivateCredentialStore(server.origin, secret);

const CONFIG = "/admin/v0/config/effective";
const SETTING = "management.allowed-hosts";
const pass = (t) => console.log(`PASS ${t}`);

/** A request without browser headers, as the command line sends it. */
async function plain(method, path, body, headers) {
  const r = await fetch(new URL(path, server), {
    method,
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", ...headers },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, etag: r.headers.get("etag"), text: await r.text() };
}

/** A new installation has no `management` setting to patch until something creates it. */
async function allow(hosts) {
  const path = "/admin/v0/config/resources/setting/management";
  let r = await plain("GET", path);
  r = r.status === 404
    ? await plain("PUT", path, { spec: { "allowed-hosts": hosts } }, { "If-None-Match": "*" })
    : await plain("PATCH", path, { "allowed-hosts": hosts }, { "If-Match": r.etag });
  assert.equal(r.status, 200, r.text);
}

async function notBanned(after) {
  const { status, text } = await plain("GET", CONFIG);
  assert.equal(status, 200, `after ${after}: ${text}`);
}

/** The answer a page gets for a management read or write; `key` null sends none. */
const ask = (page, url, { key = secret, method = "GET", mode = "cors" } = {}) =>
  page.evaluate(
    async ([url, key, method, mode]) => {
      try {
        const headers = key === null ? {} : { Authorization: `Bearer ${key}` };
        const r = await fetch(url, { method, mode, headers });
        return { status: r.status, text: await r.text() };
      } catch (e) {
        return { status: 0, text: String(e) };
      }
    },
    [url, key, method, mode],
  );

async function refused(page, url, what) {
  for (let i = 0; i < 20; i++) {
    const { status, text } = await ask(page, url, { key: i % 2 ? secret : "wrong" });
    assert.equal(status, 403, `${what}: ${text}`);
    assert.ok(text.includes(SETTING), `${what} does not name the setting: ${text}`);
  }
  await notBanned(what);
  pass(`${what}: 20 of 20 refused, loopback not banned`);
}

const sites = createServer((_, res) => res.setHeader("Content-Type", "text/html").end("<!doctype html><title>site</title>"));
await new Promise((ready) => sites.listen(0, "127.0.0.1", ready));
const at = (host) => `http://${host}:${sites.address().port}/`;
const names = ["evil.example", "panel.example", "rebind.example"];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: [`--host-resolver-rules=${names.map((n) => `MAP ${n} 127.0.0.1`).join(",")}`],
});

try {
  const config = new URL(CONFIG, server).href;
  const context = await browser.newContext();
  const open = async (url) => {
    const page = await context.newPage();
    await page.goto(url);
    return page;
  };
  await allow([]);
  const evil = await open(at("evil.example"));
  await refused(evil, config, "another site");
  await refused(await open(at("127.0.0.1")), config, "another port of this address");

  // No preflight and no readable answer: what an image or a script tag can send.
  // The page cannot read these answers, so take them from the browser.
  for (let i = 0; i < 20; i++) {
    const answered = evil.waitForResponse(config);
    await ask(evil, config, { key: null, mode: "no-cors" });
    assert.equal((await answered).status(), 403, "a request without a key");
  }
  await notBanned("requests without a key");
  pass("another site's 20 requests without a key: loopback not banned");

  const renamed = `http://rebind.example:${server.port}`;
  await refused(await open(`${renamed}/management.html`), renamed + CONFIG, "the server under an unlisted name");

  // The provider's redirect lands on the callback from another site.
  // A started login, so that only its handler answers 200. An error return ends the login
  // without a request to the provider.
  const login = await plain("POST", "/admin/v0/sign-ins", { provider: "codex" });
  assert.equal(login.status, 202, login.text);
  const state = new URL(JSON.parse(login.text).url).searchParams.get("state");
  const back = `/admin/v0/sign-ins/callback?error=access_denied&state=${state}`;
  await evil.evaluate((url) => location.assign(url), new URL(back, server).href);
  await evil.waitForURL(/sign-ins\/callback/);
  const callback = await evil.evaluate(() => performance.getEntriesByType("navigation")[0].responseStatus);
  assert.equal(callback, 200, "the sign-in callback");
  pass("a sign-in callback from another site reaches its login");

  const signIn = async (origin) => {
    const page = await open(`${origin}/management.html`);
    await page.locator('input[type="password"]').fill(secret);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    return page;
  };
  const shut = await signIn(renamed);
  await shut.getByText(SETTING).first().waitFor();
  pass("the dashboard under an unlisted name shows which setting to change");
  await (await signIn(server.origin)).getByRole("heading", { name: "Overview", level: 1 }).waitFor();
  pass("the dashboard signs in by address");

  await allow(["panel.example", "rebind.example"]);
  const panel = await open(at("panel.example"));
  // A DELETE without If-Match gets as far as the API's own refusal.
  for (const [method, want] of [["GET", 200], ["DELETE", 428]]) {
    const url = method === "GET" ? config : new URL("/admin/v0/config/resources/setting/no-such-setting", server).href;
    const { status, text } = await ask(panel, url, { method });
    assert.equal(status, want, `${method} from a listed site: ${text}`);
  }
  pass("a listed site's reads and writes with the key reach the API");
  await (await signIn(renamed)).getByRole("heading", { name: "Overview", level: 1 }).waitFor();
  pass("the dashboard signs in under a listed name");
  await refused(await open(at("evil.example")), config, "another site beside a listed one");
} finally {
  // Reported, not thrown: it must not hide why a check failed.
  await allow([]).catch((e) => {
    console.error(`could not restore the setting: ${e.message}`);
    process.exitCode = 1;
  });
  await browser.close();
  sites.close();
}
