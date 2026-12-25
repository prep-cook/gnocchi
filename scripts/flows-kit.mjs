// What the flows in flows-check.mjs share: the servers under test, answers rewritten at the network,
// and a signed-in page.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ui = fileURLToPath(new URL("..", import.meta.url));
const KEY = "mock";
const children = [];
export const stop = () => children.forEach((child) => child.kill());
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

/** The dashboard on a mock server of its own, which has 24 accounts unless `mockArgs` say else. */
export async function serve(mockArgs = ["--accounts", "24"], port = 4923) {
  const mock = await start(
    ["tools/mock/server.mjs", "--port", "0", ...mockArgs, "--key", KEY],
    {},
    /listening (http:\/\/\S+)/,
  );
  return start(
    // Without it a second preview of this folder answers with the first one's address.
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
    { CK_BACKEND: mock },
    /(http:\/\/127\.0\.0\.1:\d+)/,
  );
}

export const refusal = (status, code, detail) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify({ errors: [{ code, detail }] }),
});

/** Rewrites the answers of one route until the next page is opened. */
export const answer = (page, path, change) =>
  page.route(`**${path}`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: change(await response.json()) });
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
    return { ...list[0], ...same, ...serves, ...known, ...change(i) };
  });

/** Rewrites the usage of the provider keys; `null` makes the read fail. */
export const keyUsage = (page, change) =>
  page.route("**/admin/v0/usage/upstream-keys", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const upstream_keys = change(body.upstream_keys);
    if (upstream_keys) await route.fulfill({ response, json: { ...body, upstream_keys } });
    else await route.fulfill(refusal(502, "usage_unavailable", "The usage store does not answer."));
  });

/** The account whose row, or a control in it, has focus. */
export const focusedAccount = (page) =>
  page.evaluate(() => document.activeElement?.closest("[data-account]")?.getAttribute("data-account"));

export const shows = (page, text) => page.getByText(text).first().waitFor();

export async function open(browser, base, hash, prepare) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  await prepare?.(page);
  await page.goto(`${base}/#${hash}`);
  await page.fill("input[type=password]", KEY);
  await page.click('form button:has-text("Connect")');
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  return page;
}
