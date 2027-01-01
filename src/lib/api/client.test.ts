import { strict as assert } from "node:assert";
import { mock, test } from "node:test";
import { fakeServer } from "./fakeServer.testSupport.ts";
import { apiVersionValues } from "./openapi.gen.ts";
import type { ServerBuild } from "./client.ts";
import type { Credential } from "./credentials.ts";

const storageAccess = mock.fn(() => undefined);
for (const name of ["sessionStorage", "indexedDB"])
  Object.defineProperty(globalThis, name, { configurable: true, get: storageAccess });
Object.defineProperty(globalThis, "document", {
  configurable: true,
  value: Object.defineProperty({}, "cookie", { get: storageAccess, set: storageAccess }),
});

const server = fakeServer("http://cpa.test/proxy/management.html");
const TOKEN = "cooker-dashboard-token:/proxy/";
// Dynamic imports let fakeServer install location before the client initializes its base URL.
const { ApiError, ConnectionError, available, connect, disconnect, request } =
  await import("./client.ts");
const { routes } = await import("./routes.ts");
const {
  deleteCredentials,
  switchCredentials,
  testCredential,
  updateCredential,
  uploadCredentials,
} = await import("./credentials.ts");

const builds: (ServerBuild | null)[] = [];
let rejected = 0;
const signIn = () => connect({ unauthorized: () => rejected++, server: (b) => builds.push(b) });

test("API requests carry the session cookie and its token, never a key", async () => {
  disconnect();
  server.stored.set(TOKEN, "first-token");
  await assert.rejects(
    request(routes.readConfig),
    (e) => e instanceof ConnectionError && e.reason === "signed-out",
  );
  assert.equal(server.sent.length, 0);
  signIn();
  server.answer = () =>
    Response.json(
      { "config-version": 8 },
      {
        headers: { "X-Ck-Version": "cooker-1.0.0", "X-Ck-Commit": "abc1234" },
      },
    );
  assert.deepEqual(await request(routes.readConfig), { "config-version": 8 });
  assert.equal(server.sent[0].headers.Authorization, undefined);
  assert.equal(server.sent[0].headers["X-Ck-Dashboard"], "first-token");
  assert.equal(server.sent[0].credentials, "same-origin");
  assert.equal(server.sent[0].url.href, "http://cpa.test/proxy/admin/v0/config/effective");
  assert.deepEqual(builds.at(-1), { version: "cooker-1.0.0", commit: "abc1234", built: "" });
  // Another tab signed in: the very next request carries its token.
  server.stored.set(TOKEN, "second-token");
  await request(routes.readConfig);
  assert.equal(server.sent.at(-1)!.headers["X-Ck-Dashboard"], "second-token");
  disconnect();
  const sent = server.sent.length;
  await assert.rejects(
    request(routes.readConfig),
    (e) => e instanceof ConnectionError && e.reason === "signed-out",
  );
  assert.equal(server.sent.length, sent);
  assert.equal(storageAccess.mock.callCount(), 0);
  server.stored.clear();
});

test("only the sign-in request carries the key, and session requests work signed out", async () => {
  disconnect();
  server.sent.length = 0;
  server.answer = () =>
    Response.json(
      { errors: [{ code: "unauthorized", detail: "invalid management key" }] },
      { status: 401 },
    );
  const before = rejected;
  await assert.rejects(
    request(routes.signIn, { body: { remember: true }, outside: { key: "typed" } }),
    (e) => e instanceof ApiError && e.status === 401 && e.message === "invalid management key",
  );
  await assert.rejects(
    request(routes.checkSession, { outside: {} }),
    (e) => e instanceof ApiError && e.status === 401,
  );
  assert.equal(rejected, before, "a refused sign-in is not an ended session");
  const [typed, check] = server.sent;
  assert.equal(typed.url.href, "http://cpa.test/proxy/admin/v0/session");
  assert.equal(typed.headers.Authorization, "Bearer typed");
  assert.equal(typed.credentials, "same-origin");
  assert.equal(check.headers.Authorization, undefined);
  assert.equal(check.headers["X-Ck-Dashboard"], "1");
  for (const sent of server.sent) assert.equal(sent.headers["Ck-API-Version"], apiVersionValues[0]);
});

test("server errors keep status and message; 401 signs out", async () => {
  signIn();
  server.answer = () =>
    Response.json(
      { errors: [{ code: "unauthorized", detail: "invalid management key" }] },
      { status: 401 },
    );
  await assert.rejects(
    request(routes.readConfig),
    (e) =>
      e instanceof ApiError &&
      e.status === 401 &&
      e.message === "invalid management key" &&
      !e.notImplemented,
  );
  assert.equal(rejected, 1);
  server.answer = () =>
    Response.json(
      { errors: [{ code: "invalid_path", detail: "invalid log name" }] },
      { status: 400 },
    );
  await assert.rejects(
    request(routes.downloadErrorLog, { params: { name: "a b" } }),
    (e) => e instanceof ApiError && e.code === "invalid_path" && e.message === "invalid log name",
  );
  assert.equal(server.sent.at(-1)!.url.pathname, "/proxy/admin/v0/logs/errors/a%20b");
});

test("a 401 unauthorized of the session drops the token; no other answer does", async () => {
  signIn();
  const answer = (status: number, code?: string) => {
    server.answer = () => Response.json({ errors: [{ code }] }, { status });
  };
  const keptAfter = async (call: Parameters<typeof request>[1] = {}) => {
    server.stored.set(TOKEN, "held");
    await assert.rejects(request(routes.checkSession, call));
    return server.stored.get(TOKEN) === "held";
  };
  answer(401, "unauthorized");
  assert.equal(await keptAfter(), false, "an ended session");
  assert.equal(await keptAfter({ outside: {} }), false, "the check on page load");
  assert.equal(await keptAfter({ key: "typed" }), true, "the key may be what is wrong");
  assert.equal(await keptAfter({ outside: { key: "typed" } }), true, "a refused sign-in");
  answer(401, "passkey_refused");
  assert.equal(await keptAfter(), true);
  // A proxy in front of the server may ask for credentials of its own.
  answer(401);
  assert.equal(await keptAfter(), true);
  answer(403, "forbidden");
  assert.equal(await keptAfter(), true);
  server.stored.clear();
});

test("a 401 to a request from before another tab's sign-in changes nothing", async () => {
  signIn();
  const before = rejected;
  server.stored.set(TOKEN, "old");
  server.answer = () => {
    server.stored.set(TOKEN, "new");
    return Response.json({ errors: [{ code: "unauthorized" }] }, { status: 401 });
  };
  await assert.rejects(request(routes.readConfig), (e) => e instanceof ApiError);
  assert.equal(server.stored.get(TOKEN), "new");
  assert.equal(rejected, before);
  server.stored.clear();
});

test("a 401 to a key typed again or to a passkey does not end the session", async () => {
  signIn();
  const before = rejected;
  const refuse = (code: string) => {
    server.answer = () => Response.json({ errors: [{ code }] }, { status: 401 });
  };
  refuse("unauthorized");
  await assert.rejects(request(routes.startPasskey, { body: { label: "a" }, key: "typed" }));
  assert.equal(server.sent.at(-1)!.headers.Authorization, "Bearer typed");
  refuse("passkey_refused");
  await assert.rejects(request(routes.finishPasskey, { body: {} }));
  assert.equal(rejected, before);
});

test("an empty 404, 501 or 405 marks the route not implemented until the next sign-in", async () => {
  signIn();
  server.answer = () => Response.json({ errors: [{ code: "not_found" }] }, { status: 404 });
  await assert.rejects(
    request(routes.readConfig),
    (e) => e instanceof ApiError && !e.notImplemented,
  );
  assert.equal(available(routes.readConfig), true);
  for (const status of [404, 501, 405]) {
    server.answer = () => new Response(null, { status });
    await assert.rejects(
      request(routes.clearLogs),
      (e) => e instanceof ApiError && e.notImplemented,
    );
  }
  assert.equal(available(routes.clearLogs), false);
  signIn();
  assert.equal(available(routes.clearLogs), true);
  // This 501 is about one account.
  server.answer = () => Response.json({ errors: [{ code: "quota.no_provider" }] }, { status: 501 });
  await assert.rejects(request(routes.fetchQuota, { params: { id: "a" } }));
  assert.equal(available(routes.fetchQuota), true);
});

test("an /admin/v0 route goes beside the page and reports its error array", async () => {
  signIn();
  server.sent.length = 0;
  server.answer = () =>
    Response.json(
      { errors: [{ code: "update_check_disabled", detail: "checks are off" }] },
      { status: 503 },
    );
  await assert.rejects(
    request(routes.latestVersion),
    (e) =>
      e instanceof ApiError && e.code === "update_check_disabled" && e.message === "checks are off",
  );
  assert.equal(server.sent[0].url.href, "http://cpa.test/proxy/admin/v0/server/latest-version");
});

test("only /admin/v0 names the API version, and a 406 says the versions differ", async () => {
  signIn();
  server.sent.length = 0;
  server.answer = () => Response.json({});
  await request(routes.latestVersion);
  await request({ method: "GET", path: "/models" });
  assert.deepEqual(
    server.sent.map((s) => s.headers["Ck-API-Version"]),
    [apiVersionValues[0], undefined],
  );
  server.answer = () =>
    Response.json(
      { errors: [{ code: "api.version_mismatch", detail: "this server speaks 9.9" }] },
      { status: 406 },
    );
  await assert.rejects(
    request(routes.latestVersion),
    (e) => e instanceof ApiError && !e.notImplemented && /different versions/.test(e.message),
  );
});

test("an unknown /admin/v0 route is not implemented, though its 404 has a code", async () => {
  signIn();
  server.answer = () =>
    Response.json({ errors: [{ code: "unknown_route", detail: "no route" }] }, { status: 404 });
  await assert.rejects(
    request(routes.exportConfig),
    (e) => e instanceof ApiError && e.notImplemented && e.message === "no route",
  );
  assert.equal(available(routes.exportConfig), false);
  signIn();
});

test("an aborted read rejects as aborted, and an answer from an old session is dropped", async () => {
  signIn();
  const controller = new AbortController();
  controller.abort();
  const before = builds.length;
  await assert.rejects(
    request(routes.listCredentials, { signal: controller.signal }),
    (e) => (e as Error).name === "AbortError",
  );
  assert.equal(builds.length, before);
  server.answer = () => {
    disconnect();
    return Response.json({ credentials: [] });
  };
  await assert.rejects(
    request(routes.listCredentials),
    (e) => e instanceof ConnectionError && e.reason === "session-changed",
  );
});

test("only a refresh and the read that empties the usage queue may take 300 s", async (t) => {
  signIn();
  server.answer = () => Response.json({});
  const limits = t.mock.method(AbortSignal, "timeout");
  await request(routes.readConfig);
  await request(routes.refreshCredential, { params: { id: "a" } });
  await request(routes.drainUsageQueue, { query: { count: 1 } });
  assert.deepEqual(
    limits.mock.calls.map((call) => call.arguments[0]),
    [30_000, 300_000, 300_000],
  );
});

test("a bare answer reports empty build fields; Session keeps the earlier values", async () => {
  signIn();
  server.answer = () => new Response(null, { status: 404 });
  await assert.rejects(request(routes.clearLogs), (e) => e instanceof ApiError);
  assert.deepEqual(builds.at(-1), { version: "", commit: "", built: "" });
});

test("a 2xx body that cannot be read fails like an unreachable server", async () => {
  signIn();
  server.answer = () =>
    new Response("{not json", { headers: { "Content-Type": "application/json" } });
  await assert.rejects(
    request(routes.listCredentials),
    (e) => e instanceof ConnectionError && e.reason === "unreachable",
  );
  assert.equal(builds.at(-1), null);
  server.answer = () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new Error("connection reset"));
      },
    });
    return new Response(body);
  };
  await assert.rejects(
    request(routes.readRequestLog, { params: { id: "request-one" }, as: "text" }),
    (e) => e instanceof ConnectionError && e.reason === "unreachable",
  );
});

test("a null error body keeps the HTTP status in ApiError", async () => {
  for (const status of [400, 404, 500]) {
    signIn();
    server.answer = () => Response.json(null, { status });
    await assert.rejects(
      request(routes.readConfig),
      (e) =>
        e instanceof ApiError &&
        e.status === status &&
        e.message === `HTTP ${status}` &&
        e.code === "" &&
        e.path === routes.readConfig.path,
    );
  }
});

test("credential writes name the document they were decided on", async () => {
  signIn();
  server.sent.length = 0;
  server.answer = () => Response.json({});
  const shown = { id: "sub/a b.json", document_hash: "0a1b" } as Credential;
  await updateCredential(shown, { note: "x" });
  await deleteCredentials([shown]);
  await switchCredentials([shown], true);
  const file = new File(["{}"], "a.json");
  await uploadCredentials([file]);
  await uploadCredentials([file], "0a1b");
  const [edit, remove, off, added, replaced] = server.sent;
  assert.equal(edit.url.pathname, "/proxy/admin/v0/credentials/sub%2Fa%20b.json");
  assert.equal(edit.headers["If-Match"], '"0a1b"');
  const named = { id: shown.id, document_hash: "0a1b" };
  assert.equal(remove.url.pathname, "/proxy/admin/v0/credentials/batch");
  assert.deepEqual(remove.body, { deletions: [named] });
  assert.deepEqual(off.body, { updates: [{ ...named, disabled: true }] });
  assert.equal(added.headers["If-None-Match"], "*");
  assert.equal(added.headers["If-Match"], undefined);
  assert.equal(replaced.headers["If-Match"], '"0a1b"');
  assert.equal(replaced.headers["If-None-Match"], undefined);
});

test("an account test names a model only when one was chosen", async () => {
  signIn();
  server.sent.length = 0;
  server.answer = () => Response.json({});
  const { signal } = new AbortController();
  await testCredential("sub/a b.json", "", signal);
  await testCredential("sub/a b.json", "gpt-5", signal);
  const path = "/proxy/admin/v0/credentials/sub%2Fa%20b.json/test";
  assert.deepEqual(
    server.sent.map(({ url, body }) => [url.pathname, body]),
    [
      [path, {}],
      [path, { model: "gpt-5" }],
    ],
  );
});
