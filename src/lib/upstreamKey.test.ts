import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer } from "./api/fakeServer.testSupport.ts";
import { draftOf, type GroupDraft } from "./groupDraft.ts";
import type { KeyCheck, KeyInput, KeyTestState } from "./upstreamKey.ts";

// Dynamic imports let fakeServer install location before the client initializes its base URL.
const server = fakeServer();
const { connect } = await import("./api/client.ts");
const {
  addModels,
  createKeyTest,
  modelsOf,
  probeOf,
  skippedProxy,
  storedProxy,
  testInput,
  testKey,
} = await import("./upstreamKey.ts");
connect({ unauthorized() {}, server() {} });

const typed: KeyInput = { family: "claude", baseUrl: "", secret: "sk-typed" };
const stored: KeyInput = {
  family: "codex",
  baseUrl: "https://relay.example/v1",
  secret: "",
  stored: { authIndex: "a1", isMoved: false },
};

test("each provider's model list is asked for as the server would send the key", () => {
  assert.deepEqual(probeOf(typed), {
    method: "GET",
    url: "https://api.anthropic.com/v1/models?limit=1000",
    header: { "anthropic-version": "2023-06-01", "x-api-key": "sk-typed" },
  });
  assert.deepEqual(probeOf({ ...typed, family: "gemini" }), {
    method: "GET",
    url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
    header: { "x-goog-api-key": "sk-typed" },
  });
  // A relay gets a Claude key as a bearer token.
  assert.deepEqual(probeOf({ ...typed, baseUrl: "https://relay.example/" }), {
    method: "GET",
    url: "https://relay.example/v1/models?limit=1000",
    header: { "anthropic-version": "2023-06-01", Authorization: "Bearer sk-typed" },
  });
  assert.equal(probeOf({ ...typed, family: "vertex" }), "noList");
  assert.equal(probeOf({ ...typed, family: "codex" }), "noUrl");
  assert.equal(probeOf({ ...typed, baseUrl: "relay" }), "badUrl");
  assert.equal(probeOf({ ...typed, secret: " " }), "noKey");
});

test("a stored key is put in by the server, and never sent to another address", () => {
  assert.deepEqual(probeOf(stored), {
    method: "GET",
    url: "https://relay.example/v1/models",
    header: { Authorization: "Bearer $TOKEN$" },
    auth_index: "a1",
  });
  assert.equal(probeOf({ ...stored, stored: { isMoved: false } }), "notInUse");
  const group = {
    "base-url": stored.baseUrl,
    keys: [{ "@id": "k1", "api-key": "$secret", auth_index: "a1" }],
  };
  const draft = draftOf(group);
  const inputOf = (changes: Partial<GroupDraft>) =>
    testInput({ family: "codex", draft: { ...draft, ...changes }, stored: group }, draft.keys[0]);
  assert.deepEqual(probeOf(inputOf({})), probeOf(stored));
  assert.equal(probeOf(inputOf({ baseUrl: "https://other.example/v1" })), "moved");
});

const probed = (status_code: number, body: unknown) =>
  Response.json({ status_code, header: {}, body: JSON.stringify(body) });

test("works, refused in the provider's words without the key, or not reachable", async () => {
  server.answer = () => probed(200, { data: [{ id: "one" }, { id: "two" }] });
  assert.deepEqual(await testKey(typed), { status: "works", models: ["one", "two"] });
  server.answer = () => probed(401, { error: { message: "Bad key sk-typed." } });
  assert.deepEqual(await testKey(typed), { status: "refused", code: 401, message: "Bad key …." });
  server.answer = () =>
    Response.json({ errors: [{ code: "invalid_response", title: "x" }] }, { status: 502 });
  assert.deepEqual(await testKey(typed), { status: "unreachable" });
  assert.deepEqual(modelsOf('{"models":[{"name":"models/gemini-pro"}]}'), ["gemini-pro"]);
});

test("a stored key's refusal is its status alone: the words can hold the key", async () => {
  server.answer = () => probed(401, { error: { message: "Bad key sk-stored-secret." } });
  assert.deepEqual(await testKey(stored), { status: "refused", code: 401, message: "" });
});

test("404 and 405 from another address mean no model list, from the provider's own a refusal", async () => {
  const elsewhere = { ...typed, baseUrl: "https://relay.example/anthropic" };
  for (const code of [404, 405]) {
    server.answer = () => probed(code, {});
    assert.deepEqual(await testKey(elsewhere), { status: "noModelList" });
    for (const baseUrl of ["", "https://api.anthropic.com/"])
      assert.equal((await testKey({ ...typed, baseUrl })).status, "refused");
  }
  server.answer = () => probed(401, {});
  assert.equal((await testKey(elsewhere)).status, "refused");
});

test("a model ID that holds the typed key is left out", async () => {
  server.answer = () => probed(200, { data: [{ id: "one" }, { id: "of-sk-typed" }] });
  assert.deepEqual(await testKey(typed), { status: "works", models: ["one"] });
});

test("a 200 without a model list is not a key that works; an empty list is", async () => {
  for (const body of ["<html></html>", { error: { message: "no" } }, {}]) {
    server.answer = () => probed(200, body);
    assert.deepEqual(await testKey(typed), { status: "notList" });
  }
  server.answer = () => probed(200, { data: [] });
  assert.deepEqual(await testKey(typed), { status: "works", models: [] });
  assert.equal(modelsOf("not json"), undefined);
});

test("a changed key drops the old result and an answer still on its way", async () => {
  const shown: KeyTestState["status"][] = [];
  const answers: ((result: KeyCheck) => void)[] = [];
  const ask = () => new Promise<KeyCheck>((resolve) => answers.push(resolve));
  const key = createKeyTest((state) => shown.push(state.status));
  const first = key.run("old", ask);
  // A second press while it runs asks nothing.
  await key.run("old", ask);
  assert.equal(answers.length, 1);
  answers[0]({ status: "unreachable" });
  await first;
  key.follow("new");
  assert.deepEqual(shown, ["idle", "testing", "unreachable", "idle"]);
  const second = key.run("new", ask);
  key.follow("newer");
  answers[1]({ status: "works", models: [] });
  await second;
  assert.deepEqual(shown.slice(4), ["testing", "idle"]);
});

test("only an answer that is shown says whether the address has a model list", async () => {
  const heard: boolean[] = [];
  const answers: ((result: KeyCheck) => void)[] = [];
  const ask = () => new Promise<KeyCheck>((resolve) => answers.push(resolve));
  const key = createKeyTest(() => {});
  const run = (about: string) => key.run(about, ask, (has) => heard.push(has));
  const late = run("relay a");
  const current = run("relay b");
  answers[1]({ status: "noModelList" });
  await current;
  answers[0]({ status: "works", models: [] });
  await late;
  assert.deepEqual(heard, [false]);
});

test("the listed models are added to what was typed, never taking any away", () => {
  assert.equal(addModels("a = x\nb", ["a", "x", "c"]), "a = x\nb\nc");
  assert.equal(addModels("", ["c", "d"]), "c\nd");
  assert.equal(addModels("a", ["a"]), "a");
});

test("a typed key's test says that the stored proxy, hidden from the page, was left out", () => {
  assert.deepEqual(storedProxy("$secret"), { isProxyHidden: true });
  assert.deepEqual(storedProxy("http://u:$secret@proxy.example"), { isProxyHidden: true });
  assert.deepEqual(storedProxy("socks5://proxy.example:1080"), {
    proxyUrl: "socks5://proxy.example:1080",
  });
  assert.deepEqual(storedProxy(undefined), { proxyUrl: undefined });
  const hidden = { ...typed, ...storedProxy("$secret") };
  assert.equal("proxy_url" in (probeOf(hidden) as object), false);
  const works: KeyCheck = { status: "works", models: [] };
  assert.equal(skippedProxy(hidden, works), true);
  assert.equal(skippedProxy(hidden, { status: "unreachable" }), true);
  // Nothing was sent yet, or nothing could be.
  assert.equal(skippedProxy(hidden, { status: "testing" }), false);
  assert.equal(skippedProxy(hidden, { status: "untestable", problem: "noUrl" }), false);
  // The server puts the proxy in with a stored key, and a readable one went along.
  assert.equal(skippedProxy({ ...stored, ...storedProxy("$secret") }, works), false);
  assert.equal(skippedProxy(typed, works), false);
});
