// What the flows share: the servers under test, answers rewritten at the network, the writes a page
// sends, and a signed-in page.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pageTitle } from "./page-title.mjs";
import { signIn } from "./sign-in.mjs";

const ui = fileURLToPath(new URL("..", import.meta.url));
export const KEY = "mock";
const children = new Set();
/** Folders to remove at the end, also of a killed run. */
export const folders = new Set();
export function stop() {
  for (const child of children) child.kill("SIGKILL");
  // A killed server may still hold its folder for a moment.
  for (const folder of folders) rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
}
// A killed run must not leave its servers behind.
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => (stop(), process.exit(1)));

/** Starts a program and resolves with it and the first match of `ready` in its output. */
export function launch(command, args, options, ready) {
  const child = spawn(command, args, options);
  children.add(child);
  return new Promise((resolve, reject) => {
    let output = "";
    const read = (chunk) => {
      output += chunk;
      const match = ready.exec(output.replace(/\x1b\[[0-9;]*m/g, ""));
      if (match) resolve({ child, url: match[1] });
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", reject);
    child.on("exit", () => {
      children.delete(child);
      reject(new Error(`${args[0]} exited: ${output.slice(-500)}`));
    });
  });
}

const start = (args, env, ready) =>
  launch(process.execPath, args, { cwd: ui, env: { ...process.env, ...env } }, ready);

/** A mock server on `port`, which has 24 accounts unless `args` say else. */
export async function mockServer(port, args = ["--accounts", "24"]) {
  const { child } = await start(
    ["tools/mock/server.mjs", "--port", String(port), ...args, "--key", KEY],
    {},
    /listening (http:\/\/\S+)/,
  );
  const gone = new Promise((resolve) => child.on("exit", resolve));
  return () => (child.kill(), gone);
}

/** The built dashboard on `port`, in front of the server on `backend`. */
export async function preview(port, backend) {
  const { url } = await start(
    // Without --bypass-lock a second preview of this folder answers with the first one's address.
    [
      "node_modules/vite/bin/vite.js",
      "preview",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
      "--bypass-lock",
    ],
    { CK_BACKEND: `http://127.0.0.1:${backend}` },
    /(http:\/\/127\.0\.0\.1:\d+)/,
  );
  return url;
}

export async function serve(port, backend, args) {
  const close = await mockServer(backend, args);
  return { base: await preview(port, backend), close };
}

export const refusal = (status, code, detail, pointer, resource) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify({ errors: [{ code, detail, pointer, resource }] }),
});

/** Rewrites the answers of one route until the next page is opened. */
export const answer = (page, path, change) =>
  page.route(`**${path}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    // The flow can end, and close its page, while the answer is on its way.
    const left = (error) => {
      if (!/disposed|has been closed/.test(error.message)) throw error;
    };
    const response = await route.fetch().catch(left);
    const body = await response?.json().catch(left);
    if (body !== undefined) await route.fulfill({ response, json: change(body) }).catch(left);
  });

export const accounts = (page, change) =>
  answer(page, "/admin/v0/credentials", (body) => ({
    ...body,
    credentials: change(body.credentials),
  }));

/** `count` accounts that serve, copied from one of the mock's; `change` alters the i-th. */
export const many = (list, count, change = () => ({})) =>
  Array.from({ length: count }, (_, i) => {
    const id = `copy-${i}`;
    const file = { name: `${id}.json`, path: `/accounts/${id}.json` };
    const same = { id, ...file, email: `${id}@example.invalid`, auth_index: id };
    const serves = { status: "active", status_message: "", disabled: false, unavailable: false };
    const known = { cooldowns: [], next_retry_after: undefined, quota: { signals: {} } };
    const unread = { reported_quota: undefined };
    return { ...list[0], ...same, ...serves, ...known, ...unread, ...change(i) };
  });

/** The writes the page sends from now on, as `METHOD /path`, with their bodies. */
export function writes(page) {
  const sent = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "GET" || !path.startsWith("/admin/")) return;
    sent.push({ line: `${request.method()} ${path}`, body: request.postData() });
  });
  return sent;
}

/** Holds each write to `path` until the returned function is called. */
export async function hold(page, path) {
  let release;
  const released = new Promise((resolve) => (release = resolve));
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== "GET") await released;
    await route.fallback();
  });
  return release;
}

export const shows = (page, text) => page.getByText(text).first().waitFor();

/** What the page draws, not its copy in a screen reader's live region, which outstays it. */
export const drawn = (found) =>
  found.and(
    found.page().locator(':not([role="alert"], [role="alert"] *, [aria-live], [aria-live] *)'),
  );

/** Makes the page one opened over plain HTTP; the test alone still reads the real clipboard. */
export async function withoutClipboard(page) {
  await page.context().grantPermissions(["clipboard-read"]);
  await page.addInitScript(() => {
    window.realClipboard = navigator.clipboard;
    Object.defineProperty(Navigator.prototype, "clipboard", { value: undefined });
  });
}

/**
 * A context of its own on `hash`, at the sign-in form. With `host` the page is open at that name, as
 * from another computer; the browser finds every name under .localhost on this one.
 */
export async function visit(browser, base, hash = "", { phone, prepare, host } = {}) {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone });
  context.setDefaultTimeout(6_000);
  const page = await context.newPage();
  await prepare?.(page);
  await page.goto(`${host ? base.replace("127.0.0.1", host) : base}/#${hash}`);
  return page;
}

/** A signed-in page on `hash`, with its title drawn. */
export async function open(browser, base, hash, { key = KEY, ...options } = {}) {
  const page = await visit(browser, base, hash, options);
  await signIn(page, key);
  await pageTitle(page).waitFor();
  return page;
}

/** Where the dashboard of a preview keeps the token of its session. */
export const TOKEN = "cooker-dashboard-token:/";

/** What the dashboard sends to have the page's session cookie accepted. */
export const dashboard = (page) =>
  page.evaluate((name) => ({ "X-Ck-Dashboard": localStorage.getItem(name) }), TOKEN);

/** Writes settings as another client of the server would, past what the page holds. */
export async function configure(page, ops) {
  const write = async ({ ops, dashboard }) => {
    const { headers } = await fetch("/admin/v0/config/effective", { headers: dashboard });
    const written = await fetch("/admin/v0/config/apply", {
      method: "POST",
      headers: {
        ...dashboard,
        "Content-Type": "application/json",
        "If-Match": headers.get("etag"),
      },
      body: JSON.stringify({ ops }),
    });
    return written.status;
  };
  const status = await page.evaluate(write, { ops, dashboard: await dashboard(page) });
  if (status !== 200) throw new Error(`config write answered ${status}`);
}

/** Changes the account of the email `name` as another client of the server would. */
export async function changeAccount(page, name, fields) {
  const write = async ({ name, fields, headers }) => {
    const { credentials } = await (await fetch("/admin/v0/credentials", { headers })).json();
    const { id, document_hash } = credentials.find((a) => a.email === name);
    const changed = await fetch(`/admin/v0/credentials/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { ...headers, "If-Match": `"${document_hash}"` },
      body: JSON.stringify(fields),
    });
    return changed.status;
  };
  const status = await page.evaluate(write, { name, fields, headers: await dashboard(page) });
  if (status !== 200) throw new Error(`account write answered ${status}`);
}

/** Resolves once `read` returns true, for what no locator can wait on. */
export async function until(read, what, timeout = 6_000) {
  const end = Date.now() + timeout;
  while (!(await read())) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** The dialog on top, and the rows of the page's table. */
export const dialog = (page) => page.locator("dialog[open]").last();
export const rows = (page) => page.locator("[role=main] tbody tr");

/** The contrast of an element's text against what is painted behind it. */
export const contrast = (locator) =>
  locator.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    const layer = (color) => {
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const chain = [];
    for (let at = element; at; at = at.parentElement) chain.unshift(at);
    layer("white");
    for (const at of chain) layer(getComputedStyle(at).backgroundColor);
    const behind = luminance();
    // The label may carry a color of its own inside the button.
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    while (text && !text.textContent.trim()) text = walker.nextNode();
    layer(getComputedStyle(text?.parentElement ?? element).color);
    const front = luminance();
    return (Math.max(front, behind) + 0.05) / (Math.min(front, behind) + 0.05);
  });
