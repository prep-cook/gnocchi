import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { addPasskeyRoutes } from "./passkeys.mjs";
import { startMock } from "./start.mjs";

const KEY = { Authorization: "Bearer mock" };
const SESSION = "/admin/v0/session";
const PASSKEYS = "/admin/v0/passkeys";

/** A mock opened at a host name, with a client that keeps its session cookie. */
async function opened(t, args) {
  const { child, base } = await startMock(args);
  t.after(async () => {
    child.kill();
    await once(child, "exit");
  });
  let cookie = "";
  // The dashboard token of the latest sign-in, sent with every request as the dashboard does.
  let token = "1";
  const at = base.replace("127.0.0.1", "localhost");
  const call = async (method, path, { headers, body, from = at } = {}) => {
    const answer = await fetch(`${from}${path}`, {
      method,
      headers: { "X-Ck-Dashboard": token, Cookie: cookie, ...headers },
      body: body && JSON.stringify(body),
    });
    cookie = answer.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    const text = await answer.text();
    const json = text ? JSON.parse(text) : undefined;
    token = json?.dashboard_token ?? token;
    return { status: answer.status, code: json?.errors?.[0].code, json };
  };
  const register = async (label, id) => {
    const body = { label };
    const options = await call("POST", `${PASSKEYS}/register/options`, { headers: KEY, body });
    if (options.status !== 200) return options;
    const { ceremony_id } = options.json;
    const answer = { ceremony_id, credential: { id } };
    return call("POST", `${PASSKEYS}/register/finish`, { body: answer });
  };
  const signIn = () => call("POST", SESSION, { headers: KEY, body: {} });
  return { base, at, call, register, signIn };
}

test("passkeys work at the first host name the mock is opened at, unless they are off", async (t) => {
  const on = await opened(t);
  assert.equal((await on.call("GET", "/admin", { from: on.base })).json.passkeys, false);
  assert.equal((await on.call("GET", "/admin")).json.passkeys, true);
  assert.equal((await on.call("GET", "/admin", { from: on.base })).json.passkeys, false);
  const off = await opened(t, ["--accounts", "0", "--no-passkeys"]);
  assert.equal((await off.call("GET", "/admin")).json.passkeys, false);
  assert.equal((await off.call("POST", `${SESSION}/passkey/options`)).code, "passkeys_disabled");
});

test("a passkey is added with session and key, signs in, and its deletion ends the sessions", async (t) => {
  const { call, register, signIn } = await opened(t);
  const options = `${PASSKEYS}/register/options`;
  assert.equal((await call("POST", options, { headers: KEY, body: { label: "a" } })).status, 401);
  await signIn();
  assert.equal((await call("POST", options, { body: { label: "a" } })).status, 401);
  assert.equal((await register("Laptop", "one")).status, 201);
  assert.equal((await register("Again", "one")).code, "passkey_exists");
  assert.equal((await register(" ", "two")).code, "invalid_value");

  const started = await call("POST", `${SESSION}/passkey/options`, { body: { remember: true } });
  const { ceremony_id } = started.json;
  const finish = (id) =>
    call("POST", `${SESSION}/passkey/finish`, { body: { ceremony_id, credential: { id } } });
  assert.equal((await finish("unknown")).code, "passkey_refused");
  assert.equal((await finish("one")).code, "passkey_refused", "an attempt takes one answer");
  await call("DELETE", SESSION);
  const next = await call("POST", `${SESSION}/passkey/options`, { body: {} });
  const body = { ceremony_id: next.json.ceremony_id, credential: { id: "one" } };
  assert.equal((await call("POST", `${SESSION}/passkey/finish`, { body })).status, 200);

  const { passkeys } = (await call("GET", PASSKEYS)).json;
  assert.deepEqual(
    passkeys.map((p) => [p.label, p.rp_id, p.credential]),
    [["Laptop", "localhost", undefined]],
  );
  const path = `${PASSKEYS}/${passkeys[0].id}`;
  const remove = (headers) => call("DELETE", path, { headers });
  assert.equal((await remove({ "If-Match": '"1"' })).status, 401);
  assert.equal((await remove(KEY)).status, 428);
  assert.equal((await remove({ ...KEY, "If-Match": '"2"' })).status, 412);
  const open = await call("POST", `${SESSION}/passkey/options`, { body: {} });
  await register("Phone", "two");
  assert.equal((await remove({ ...KEY, "If-Match": '"1"' })).status, 204);
  assert.equal((await call("GET", SESSION)).status, 401);
  const late = { ceremony_id: open.json.ceremony_id, credential: { id: "two" } };
  const answer = await call("POST", `${SESSION}/passkey/finish`, { body: late });
  assert.equal(answer.code, "passkey_refused", "the deletion ended the attempt under way");
});

test("the configuration has the passkey address on its first read", async (t) => {
  const { at, call } = await opened(t);
  const { json } = await call("GET", "/admin/v0/config/effective", { headers: KEY });
  assert.equal(json.management["passkey-origin"], at);
});

test("an address has eight attempts under way, and one that ran out no longer counts", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const handlers = new Map();
  const management = {};
  const openedAt = addPasskeyRoutes({
    on: (method, path, handler) => handlers.set(`${method} ${path}`, handler),
    ok: (body, status = 200) => ({ status, body }),
    refuse: (status, code) => ({ status, code }),
    obj: () => ({}),
    management: () => management,
  });
  const start = (remoteAddress) => {
    const req = { headers: { host: "localhost" }, socket: { remoteAddress } };
    openedAt(req);
    return handlers.get(`POST ${SESSION}/passkey/options`)({ req });
  };
  for (let i = 0; i < 8; i++) assert.equal(start("one").status, 200);
  t.mock.timers.tick(60_000);
  const ninth = start("one");
  assert.deepEqual([ninth.status, ninth.code], [429, "rate_limited"]);
  assert.deepEqual(ninth.headers, { "Retry-After": "240" });
  assert.equal(start("two").status, 200);
  t.mock.timers.tick(240_000);
  assert.equal(start("one").status, 200);
});

test("the seventeenth passkey is refused", async (t) => {
  const { register, signIn } = await opened(t);
  await signIn();
  for (let i = 0; i < 16; i++) assert.equal((await register(`Key ${i}`, `id-${i}`)).status, 201);
  assert.equal((await register("One more", "more")).code, "passkey_limit");
});

test("a key opens a session, which takes the cookie only beside its own token", async () => {
  const { child, base } = await startMock();
  try {
    const headers = { Authorization: "Bearer mock" };
    const signIn = async (cookie) => {
      const init = { method: "POST", headers: { ...headers, ...(cookie && { Cookie: cookie }) } };
      const opened = await fetch(`${base}/admin/v0/session`, init);
      assert.equal(opened.status, 200);
      const { dashboard_token: token } = await opened.json();
      return { cookie: opened.headers.get("set-cookie").split(";")[0], token };
    };
    const read = async (path, cookie, token) => {
      const sent = { Cookie: cookie, ...(token && { "X-Ck-Dashboard": token }) };
      return (await fetch(`${base}/admin/v0/${path}`, { headers: sent })).status;
    };
    const one = await signIn();
    const two = await signIn();
    assert.equal((await fetch(`${base}/admin/v0/credentials`)).status, 401);
    for (const path of ["session", "credentials"]) {
      for (const token of [undefined, "1", two.token])
        assert.equal(await read(path, one.cookie, token), 401, `${path} with ${token}`);
    }
    assert.equal(await read("session", one.cookie, one.token), 204);
    // A sign-in replaces the session whose cookie it carries.
    const three = await signIn(one.cookie);
    assert.equal(await read("session", one.cookie, one.token), 401);
    assert.equal(await read("session", three.cookie, three.token), 204);
    // Signing out takes any value of the header, and no request without it.
    const signOut = async (sent) => {
      const init = { method: "DELETE", headers: { Cookie: three.cookie, ...sent } };
      return (await fetch(`${base}/admin/v0/session`, init)).status;
    };
    assert.equal(await signOut({}), 403);
    assert.equal(await signOut({ "X-Ck-Dashboard": "1" }), 204);
    assert.equal(await read("session", three.cookie, three.token), 401);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});
