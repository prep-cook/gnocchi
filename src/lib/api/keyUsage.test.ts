import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer } from "./fakeServer.testSupport.ts";

const server = fakeServer("http://cpa.test/proxy/management.html");
// Dynamic imports let fakeServer install location before the client initializes its base URL.
const { ApiError, ConnectionError } = await import("./client.ts");
const { lookUpKey } = await import("./keyUsage.ts");

const answer = {
  state: "ready",
  tokens: null,
  cost_usd: null,
  resets_at: null,
  expires_at: null,
};

test("the key goes in the header alone, without a cookie or the dashboard's header", async () => {
  server.sent.length = 0;
  server.answer = () => Response.json(answer);
  assert.deepEqual(await lookUpKey("fake-client-key"), answer);
  const [sent] = server.sent;
  assert.equal(sent.method, "GET");
  assert.equal(sent.url.href, "http://cpa.test/proxy/v1/key/usage");
  assert.deepEqual(sent.headers, { Authorization: "Bearer fake-client-key" });
  assert.equal(sent.credentials, "omit");
  assert.equal(sent.body, undefined);
});

test("a refusal keeps its status, and a 429 the time to wait", async () => {
  for (const [status, headers, retryAfter] of [
    [401, {}, undefined],
    [404, {}, undefined],
    [429, { "Retry-After": "42" }, 42],
  ] as const) {
    server.answer = () => Response.json({ error: { message: "no" } }, { status, headers });
    await assert.rejects(
      lookUpKey("fake-client-key"),
      (e) => e instanceof ApiError && e.status === status && e.retryAfter === retryAfter,
    );
  }
});

test("no answer, or one that is not JSON, reads as not reachable", async () => {
  const unreachable = (e: unknown) => e instanceof ConnectionError && e.reason === "unreachable";
  server.answer = () => Promise.reject(new TypeError("fetch failed"));
  await assert.rejects(lookUpKey("fake-client-key"), unreachable);
  server.answer = () => new Response("<html>");
  await assert.rejects(lookUpKey("fake-client-key"), unreachable);
});

test("an answer that is not a key's usage reads as not reachable", async () => {
  const tokens = { used: 1, limit: 10 };
  const cost_usd = { used: "0.500000000", limit: "10" };
  for (const good of [
    { ...answer, tokens },
    { ...answer, cost_usd },
    { ...answer, accounts: [] },
    { ...answer, accounts: [{ provider: "claude", windows: [], observed_at: "" }] },
  ]) {
    server.answer = () => Response.json(good);
    assert.deepEqual(await lookUpKey("fake-client-key"), good);
  }
  for (const wrong of [
    null,
    "ok",
    {},
    { ...answer, state: "sleeping" },
    { state: "ready", expires_at: null },
    { ...answer, cost_usd: undefined },
    { ...answer, tokens: {} },
    { ...answer, tokens: { ...tokens, used: "1" } },
    { ...answer, cost_usd: { ...cost_usd, used: 0.5 } },
    { ...answer, accounts: {} },
    { ...answer, accounts: null },
    { ...answer, accounts: [null] },
    { ...answer, accounts: [{ provider: "claude" }] },
    { ...answer, accounts: [{ provider: "claude", windows: {} }] },
  ]) {
    server.answer = () => Response.json(wrong);
    await assert.rejects(
      lookUpKey("fake-client-key"),
      (e) => e instanceof ConnectionError && e.reason === "unreachable",
      JSON.stringify(wrong),
    );
  }
});

test("a key no header can carry is an unknown key, and is not sent", async () => {
  server.sent.length = 0;
  await assert.rejects(lookUpKey("fake－key"), (e) => e instanceof ApiError && e.status === 401);
  assert.equal(server.sent.length, 0);
});

test("a lookup that was given up rejects with the reason, not as a lost server", async () => {
  const control = new AbortController();
  const reason = new Error("left the view");
  control.abort(reason);
  await assert.rejects(lookUpKey("fake-client-key", control.signal), (e) => e === reason);
});
