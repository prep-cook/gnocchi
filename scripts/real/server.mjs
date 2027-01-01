// The released server of a journey: started in a fresh folder, asked as an operator's or a client's
// own program would ask it, and removed with its folder.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { folders, launch } from "../flows-kit.mjs";

export const KEY = "real-check-management-key";

if (!process.env.COOKER_BIN) {
  console.error("Set COOKER_BIN to the server that the journeys run against.");
  process.exit(1);
}
// Against the caller's folder: each server starts in a folder of its own.
const COOKER = resolve(process.env.COOKER_BIN);

/**
 * Starts a server on `port` whose database, accounts and logs are in a folder of its own. `more`
 * holds sections for the file it starts with.
 */
export async function startCooker(port, more) {
  const folder = mkdtempSync(join(tmpdir(), "gnocchi-real-"));
  folders.add(folder);
  const config = join(folder, "config.yaml");
  const sections = {
    server: { host: "127.0.0.1", port },
    management: { "secret-key": KEY },
    // The built-in list alone: no journey reads prices from the network.
    models: { prices: "off" },
    ...more,
  };
  // JSON is YAML too.
  writeFileSync(config, JSON.stringify(sections));
  const options = {
    cwd: folder,
    // Nothing of the caller's own server reaches this one.
    env: {
      PATH: process.env.PATH,
      HOME: folder,
      TMPDIR: folder,
      XDG_RUNTIME_DIR: folder,
      CK_NO_UPDATE_CHECK: "1",
    },
  };
  const origin = `http://127.0.0.1:${port}`;
  const { child } = await launch(COOKER, ["--config", config, "--local-model"], options, /(listening)/i);
  const gone = new Promise((resolve) => child.on("exit", resolve));
  const close = async () => {
    child.kill("SIGKILL");
    await gone;
    rmSync(folder, { recursive: true, force: true });
    folders.delete(folder);
  };
  return { origin, folder, close };
}

/** Asks the management API with the management key, and resolves with the answer and its body. */
export async function manage(origin, method, path, body, { key = KEY, ...headers } = {}) {
  const isForm = body instanceof FormData;
  const response = await fetch(`${origin}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body === undefined || isForm ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined || isForm ? body : JSON.stringify(body),
  });
  const text = await response.text();
  const isJson = /json/.test(response.headers.get("content-type") ?? "");
  return { status: response.status, headers: response.headers, body: isJson ? JSON.parse(text) : text };
}

/** Writes the configuration as another client of the server would. */
export async function configure(origin, ops) {
  const { headers } = await manage(origin, "GET", "/admin/v0/config/effective");
  const match = { "If-Match": headers.get("etag") };
  const { status, body } = await manage(origin, "POST", "/admin/v0/config/apply", { ops }, match);
  if (status !== 200) throw new Error(`config write answered ${status}: ${JSON.stringify(body)}`);
}

const from = (content) => [{ role: "user", content }];
/** One request in each client format: its path and its body. */
const formats = {
  chat: (model, text) => ["/v1/chat/completions", { model, messages: from(text) }],
  responses: (model, input) => ["/v1/responses", { model, input }],
  claude: (model, text) => ["/v1/messages", { model, max_tokens: 64, messages: from(text) }],
  gemini: (model, text) => [
    `/v1beta/models/${model}:generateContent`,
    { contents: [{ role: "user", parts: [{ text }] }] },
  ],
};

/**
 * Sends one request as a tool with the client key `key` would, and resolves with the answer. `more`
 * holds further fields of its body.
 */
export async function ask(origin, key, model, options = {}) {
  const { format = "chat", stream = false, text = "Hello", more } = options;
  const [path, fields] = formats[format](model, text);
  const body = { ...fields, ...more };
  const isStream = stream && format !== "gemini";
  const response = await fetch(
    `${origin}${stream && !isStream ? `${path.replace(":g", ":streamG")}?alt=sse` : path}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(isStream ? { ...body, stream } : body),
    },
  );
  return { status: response.status, headers: response.headers, text: await response.text() };
}

/** The ids `/v1/models` lists for the client key. */
export async function listed(origin, key) {
  const response = await fetch(`${origin}/v1/models`, { headers: { Authorization: `Bearer ${key}` } });
  const body = await response.json();
  return { status: response.status, ids: (body.data ?? []).map(({ id }) => id) };
}
