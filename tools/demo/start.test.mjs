import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import contract from "../../contract/openapi.json" with { type: "json" };

const PAGE = "https://static.example/gnocchi/pr-14/";
const API = `${PAGE}admin/v0/`;
// The one name the dashboard keeps its token under, for a page in this folder.
const TOKEN = "cooker-dashboard-token:/gnocchi/pr-14/";
/** The page's localStorage. */
const stored = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (name) => stored.get(name) ?? null,
    setItem: (name, value) => stored.set(name, value),
    removeItem: (name) => stored.delete(name),
  },
});

// As vite.demo.config.ts: the mock gets the stand-ins. The dashboard itself needs a browser; in
// its place a module asks, as it does first, whether there is a session.
const standIns = new URL("./node.mjs", import.meta.url).href;
const sent = `{ "X-Ck-Dashboard": localStorage.getItem("${TOKEN}") }`;
const page = `globalThis.atStart = fetch("${API}session", { headers: ${sent} });`;
registerHooks({
  resolve(specifier, context, next) {
    const found = (url) => ({ url, format: "module", shortCircuit: true });
    if (specifier.startsWith("node:") && context.parentURL?.includes("/tools/mock/"))
      return found(standIns);
    if (specifier.endsWith("/src/main.tsx"))
      return found(`data:text/javascript,${encodeURIComponent(page)}`);
    return next(specifier, context);
  },
});

/** The requests that left the page. */
const passedOn = [];
globalThis.location = { href: `${PAGE}index.html#/accounts` };
globalThis.fetch = async (...args) => {
  passedOn.push(args);
  return new Response("from the host");
};
await import("./start.mjs");
const { Buffer: pageBuffer, isDeepStrictEqual: pageEqual } = await import("./node.mjs");
const { clientKeyOf } = await import("../mock/scenario.mjs");

// As the dashboard sends them; the mock answers 406 to another version.
const headers = () => ({
  "X-Ck-Dashboard": stored.get(TOKEN) ?? "1",
  "Ck-API-Version": contract.info.version,
});
const ask = (path, init = {}) =>
  fetch(`${API}${path}`, { ...init, headers: { ...headers(), ...init.headers } });
const accounts = async () => (await (await ask("credentials")).json()).credentials;

test("the page starts signed in, under a sub-path, and reads the mock's accounts", async () => {
  assert.equal((await globalThis.atStart).status, 204);
  const list = await accounts();
  assert.equal(list.length, 42);
  assert.ok(list.every((a) => /^[0-9a-f]{64}$/.test(a.document_hash)));
  assert.equal(new Set(list.map((a) => a.document_hash)).size, 42);
  assert.equal((await (await fetch(`${PAGE}healthz`)).json()).status, "ok");
  assert.deepEqual(passedOn, []);
});

test("the cookie alone is refused", async () => {
  const bare = { headers: { "X-Ck-Dashboard": "1" } };
  assert.equal((await ask("session", bare)).status, 401);
  assert.equal((await ask("credentials", bare)).status, 401);
});

test("each of the mock's client keys looks up its own state inside the page", async () => {
  const lookUp = (end) =>
    fetch(`${PAGE}v1/key/usage`, {
      headers: { Authorization: `Bearer ${clientKeyOf(end)}` },
    });
  const states = { abcd: "ready", cdef: "limit_reached", def0: "expired", ef01: "disabled" };
  for (const [end, state] of Object.entries(states)) {
    const answer = await (await lookUp(end)).json();
    assert.equal(answer.state, state, end);
    assert.equal("accounts" in answer, false);
  }
  assert.equal((await lookUp("none")).status, 401);
  assert.deepEqual(passedOn, []);
});

test("passkeys work at the page's own address, and the list has one of another host", async () => {
  assert.equal((await (await fetch(`${PAGE}admin`, { headers: headers() })).json()).passkeys, true);
  const { passkeys } = await (await ask("passkeys")).json();
  assert.deepEqual(
    passkeys.map((p) => p.rp_id),
    ["old.example.invalid", "static.example"],
  );
  assert.deepEqual(passedOn, []);
});

test("the next read shows a write", async () => {
  const [first] = await accounts();
  const answer = await ask(`credentials/${encodeURIComponent(first.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "If-Match": `"${first.document_hash}"` },
    body: JSON.stringify({ note: "共用" }),
  });
  assert.equal(answer.status, 200);
  assert.equal((await accounts()).find((a) => a.id === first.id).note, "共用");

  const body = new FormData();
  body.append("file", new File(['{"type":"claude"}'], "added.json"));
  const upload = await ask("credentials", {
    method: "POST",
    headers: { "If-None-Match": "*" },
    body,
  });
  assert.deepEqual(await upload.json(), { saved: ["added.json"], failed: [] });
  assert.ok((await accounts()).some((a) => a.id === "added.json"));
});

test("signing out ends the session, and the key opens a new one", async () => {
  assert.equal((await ask("session", { method: "DELETE" })).status, 204);
  assert.equal((await ask("credentials")).status, 401);
  const signIn = (key) =>
    ask("session", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: "{}" });
  assert.equal((await signIn("wrong")).status, 401);
  assert.equal((await ask("credentials")).status, 401);
  const opened = await signIn("mock");
  assert.equal(opened.status, 200);
  stored.set(TOKEN, (await opened.json()).dashboard_token);
  assert.equal((await ask("credentials")).status, 200);
});

test("a request for anything else goes to the real fetch unchanged", async () => {
  const init = { cache: "no-store" };
  const others = [
    `${PAGE}licenses.json`,
    `${PAGE}healthz.html`,
    "https://static.example/admin/v0/credentials",
    "https://other.example/gnocchi/pr-14/admin/v0/credentials",
  ];
  passedOn.length = 0;
  for (const url of others) assert.equal(await (await fetch(url, init)).text(), "from the host");
  assert.deepEqual(
    passedOn,
    others.map((url) => [url, init]),
  );
});

test("an aborted call rejects with the signal's reason and changes nothing", async () => {
  const [first] = await accounts();
  const control = new AbortController();
  const reason = new Error("left the page");
  const asked = ask(`credentials/${encodeURIComponent(first.id)}`, {
    method: "DELETE",
    headers: { "If-Match": `"${first.document_hash}"` },
    signal: control.signal,
  });
  control.abort(reason);
  await assert.rejects(asked, (error) => error === reason);
  assert.equal((await accounts())[0].id, first.id);
});

test("the stand-ins this test does not run through the mock agree with Node", () => {
  const text = "é 共用 😀";
  assert.equal(pageBuffer.byteLength(text), Buffer.byteLength(text));
  assert.equal(pageBuffer.concat([Buffer.from(text)]).toString("utf8"), text);
  const values = [null, undefined, 0, "", "a", [], {}, [1], { a: 1 }, { a: undefined }, { b: 1 }];
  const nested = [
    { a: [1, { b: null }], c: 2 },
    { c: 2, a: [1, { b: null }] },
    { a: [1, {}], c: 2 },
  ];
  for (const a of [...values, ...nested])
    for (const b of [...values, ...nested])
      assert.equal(
        pageEqual(structuredClone(a), structuredClone(b)),
        isDeepStrictEqual(a, b),
        `${JSON.stringify(a)} and ${JSON.stringify(b)}`,
      );
});
