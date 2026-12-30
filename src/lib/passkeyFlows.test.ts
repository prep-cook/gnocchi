import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer, type Sent } from "./api/fakeServer.testSupport.ts";

const server = fakeServer("http://cpa.test/router/management.html");
// Dynamic imports let fakeServer install location before the client initializes its base URL.
const { ApiError, connect } = await import("./api/client.ts");
const { addPasskey, holdsKey, isPasskeyName, removePasskey, WrongKeyError } =
  await import("./passkeyWrites.ts");
const { isCancelled } = await import("./passkeyErrors.ts");
const { cancelSignIns, openPasskeySession, openSession } = await import("./session.ts");
const passkeyWords = (await import("../i18n/passkeys.ts")).default.en;
const appWords = (await import("../i18n/app.ts")).default.en;

const API = "/router/admin/v0";
const TOKEN = "cooker-dashboard-token:/router/";
const SESSION = `GET ${API}/session`;
const SIGN_IN = `POST ${API}/session/passkey`;
const ADD = `POST ${API}/passkeys/register`;
const CREDENTIAL = { id: "credential", type: "public-key" };
const passkey = {
  id: "p 1",
  label: "Laptop",
  rp_id: "cpa.test",
  created_at: "2026-12-25T00:00:00Z",
  rev: 7,
};

let ended = 0;
const hooks = { unauthorized: () => void ended++, server() {} };
/** The requests and the browser's prompt, in the order they came. */
let steps: string[] = [];
let prompt: (signal: AbortSignal) => Promise<unknown>;

const accept = () => Promise.resolve({ toJSON: () => CREDENTIAL });
const reject = (name: string) => () => Promise.reject(new DOMException("in the browser", name));
type Asked = { publicKey: unknown; signal: AbortSignal };
const ask =
  (method: string) =>
  ({ publicKey, signal }: Asked) => {
    steps.push(`${method} ${JSON.stringify(publicKey)}`);
    return prompt(signal);
  };
Object.assign(globalThis, {
  PublicKeyCredential: {
    parseCreationOptionsFromJSON: (creation: unknown) => ({ creation }),
    parseRequestOptionsFromJSON: (request: unknown) => ({ request }),
  },
});
Object.defineProperty(navigator, "credentials", {
  value: { create: ask("create"), get: ask("get") },
});

const refused = (status: number, code: string, headers = {}) =>
  Response.json({ errors: [{ status, code, detail: `${code} it is` }] }, { status, headers });
const done = () => new Response(null, { status: 204 });
const CREATE = 'create {"creation":{"challenge":"abc"}}';
const GET = 'get {"request":{"challenge":"abc"}}';
const FINISHING = "finishing";

/** Starts over: every step works but the ones `answers` name. */
function reset(answers: Record<string, () => Response> = {}) {
  steps = [];
  ended = 0;
  unconfirmed = 0;
  prompt = accept;
  server.sent.length = 0;
  server.answer = (s: Sent) => {
    const line = `${s.method} ${s.url.pathname}`;
    steps.push(line);
    if (answers[line]) return answers[line]();
    if (line.endsWith("/options"))
      return Response.json({ ceremony_id: "c1", public_key: { challenge: "abc" } });
    if (line === `${SIGN_IN}/finish` || line === `POST ${API}/session`)
      return Response.json({ dashboard_token: "passkey-token" });
    return line === `${ADD}/finish` ? Response.json(passkey, { status: 201 }) : done();
  };
  connect(hooks);
}
const live = () => new AbortController().signal;
let unconfirmed = 0;
const add = (signal = live()) => addPasskey("Laptop", "typed", signal, () => void unconfirmed++);
const enter = (signal = live()) =>
  openPasskeySession(true, hooks, signal, () => void steps.push(FINISHING));
const said = async (work: Promise<unknown>) => {
  const error = await work.then(
    () => assert.fail("it went through"),
    (e: unknown) => e,
  );
  assert.ok(error instanceof Error);
  return error.message;
};

test("adding asks the server, then the browser, and sends the key on the first request only", async () => {
  reset();
  assert.deepEqual(await add(), passkey);
  assert.deepEqual(steps, [`${ADD}/options`, CREATE, `${ADD}/finish`]);
  const [options, finish] = server.sent;
  assert.deepEqual(options.body, { label: "Laptop" });
  assert.equal(options.headers.Authorization, "Bearer typed");
  assert.deepEqual(finish.body, { ceremony_id: "c1", credential: CREDENTIAL });
  assert.equal(finish.headers.Authorization, undefined);
});

test("a cancelled prompt adds nothing and is no error", async () => {
  for (const name of ["NotAllowedError", "AbortError"]) {
    reset();
    prompt = reject(name);
    assert.equal(await add(), null, name);
    assert.deepEqual(steps, [`${ADD}/options`, CREATE]);
    assert.equal(unconfirmed, 0);
  }
  // As a password manager says it.
  reset();
  prompt = () => Promise.reject(Object.assign(new Error("timed out"), { name: "AbortError" }));
  assert.equal(await add(), null);
});

test("only a finish without a clear answer may have stored the passkey", async () => {
  const options = `${ADD}/options`;
  const finish = `${ADD}/finish`;
  const noAnswer = () => {
    throw new TypeError("Failed to fetch");
  };
  const cases: [string, () => Response, number][] = [
    [options, () => refused(401, "unauthorized"), 0],
    [options, () => refused(503, "store_failed"), 0],
    [options, noAnswer, 0],
    [finish, () => refused(401, "passkey_refused"), 0],
    [finish, () => refused(409, "passkey_exists"), 0],
    [finish, () => refused(503, "store_failed"), 1],
    [finish, noAnswer, 1],
  ];
  for (const [i, [line, answer, times]] of cases.entries()) {
    reset({ [line]: answer });
    await assert.rejects(add());
    assert.equal(unconfirmed, times, `case ${i}: ${line}`);
  }

  const control = new AbortController();
  const leave = () => {
    control.abort();
    throw control.signal.reason;
  };
  reset({ [finish]: leave });
  assert.equal(await add(control.signal), null);
  assert.equal(unconfirmed, 1, "left while the server was storing it");
});

test("a refused key is told from an ended session, which signs the tab out", async () => {
  const unauthorized = () => refused(401, "unauthorized");
  reset({ [`${ADD}/options`]: unauthorized });
  await assert.rejects(add(), WrongKeyError);
  assert.deepEqual(steps, [`${ADD}/options`, SESSION]);
  assert.equal(ended, 0);

  reset({ [`${ADD}/options`]: unauthorized, [SESSION]: unauthorized });
  await assert.rejects(add(), (e) => e instanceof ApiError && e.status === 401);
  assert.equal(ended, 1);
});

test("each refusal of a new passkey has its own words", async () => {
  const cases = [
    ["options", 409, "passkey_limit", passkeyWords["passkeys.error.limit"]],
    ["options", 404, "passkeys_disabled", passkeyWords["passkeys.error.disabled"]],
    ["options", 400, "sensitive_value", passkeyWords["passkeys.error.sensitive"]],
    ["finish", 409, "passkey_exists", passkeyWords["passkeys.error.exists"]],
    ["finish", 401, "passkey_refused", passkeyWords["passkeys.error.refused"]],
    ["finish", 503, "store_failed", passkeyWords["passkeys.error.unconfirmed"]],
  ] as const;
  for (const [step, status, code, words] of cases) {
    reset({ [`${ADD}/${step}`]: () => refused(status, code) });
    assert.equal(await said(add()), words, code);
    assert.equal(ended, 0, code);
  }
  reset({ [`${ADD}/options`]: () => refused(429, "rate_limited", { "Retry-After": "20" }) });
  assert.match(await said(add()), /Try again in 20\s?s/);
});

test("what the browser refuses is said in the dashboard's words", async () => {
  reset();
  prompt = reject("InvalidStateError");
  assert.equal(await said(add()), passkeyWords["passkeys.error.exists"]);
  prompt = reject("SecurityError");
  assert.equal(await said(add()), passkeyWords["passkeys.error.address"]);
  // A password manager throws a plain Error with the name set.
  const say = (name: string) => () =>
    Promise.reject(Object.assign(new Error("Something went wrong"), { name }));
  prompt = say("InvalidStateError");
  assert.equal(await said(add()), passkeyWords["passkeys.error.exists"]);
  prompt = say("UnknownError");
  const detail = "UnknownError: Something went wrong";
  assert.equal(
    await said(add()),
    passkeyWords["passkeys.error.browser"].replace("{detail}", detail),
  );
});

test("deleting names the revision, with the key; an unconfirmed one has still ended the sessions", async () => {
  const line = `DELETE ${API}/passkeys/p%201`;
  reset();
  assert.equal(await removePasskey(passkey, "typed"), true);
  assert.deepEqual(steps, [line]);
  assert.equal(server.sent[0].headers["If-Match"], '"7"');
  assert.equal(server.sent[0].headers.Authorization, "Bearer typed");
  reset({ [line]: () => refused(503, "store_failed") });
  assert.equal(await removePasskey(passkey, "typed"), false);
  reset({ [line]: () => refused(401, "unauthorized") });
  await assert.rejects(removePasskey(passkey, "guess"), WrongKeyError);
});

test("signing in with a passkey sends no key, and what was ticked", async () => {
  reset();
  await enter();
  assert.deepEqual(steps, [`${SIGN_IN}/options`, GET, FINISHING, `${SIGN_IN}/finish`, SESSION]);
  assert.deepEqual(server.sent[0].body, { remember: true, path: "/router/" });
  assert.deepEqual(server.sent[1].body, { ceremony_id: "c1", credential: CREDENTIAL });
  for (const sent of server.sent) assert.equal(sent.headers.Authorization, undefined);
  assert.equal(server.stored.get(TOKEN), "passkey-token");
  assert.equal(server.sent.at(-1)!.headers["X-Ck-Dashboard"], "passkey-token");
});

test("a prompt cancelled or taken back ends the sign-in without words", async () => {
  reset();
  prompt = reject("NotAllowedError");
  await assert.rejects(enter(), isCancelled);
  assert.deepEqual(steps, [`${SIGN_IN}/options`, GET]);

  reset();
  const control = new AbortController();
  prompt = (signal) =>
    new Promise((_, fail) => {
      signal.addEventListener("abort", () => fail(signal.reason as DOMException));
      control.abort();
    });
  await assert.rejects(enter(control.signal), isCancelled);
  assert.deepEqual(steps, [`${SIGN_IN}/options`, GET]);
});

test("a sign-out in another tab during the options or the prompt ends the sign-in", async () => {
  const words = appWords["app.signIn.signedOutElsewhere"];
  const options = `${SIGN_IN}/options`;
  const answer = () => {
    cancelSignIns();
    return Response.json({ ceremony_id: "c1", public_key: { challenge: "abc" } });
  };
  reset({ [options]: answer });
  assert.equal(await said(enter()), words);
  assert.deepEqual(steps, [options]);

  reset();
  prompt = () => {
    cancelSignIns();
    return accept();
  };
  assert.equal(await said(enter()), words);
  assert.deepEqual(steps, [options, GET]);
});

test("a refused passkey sign-in points at the key, and a refused key never at passkeys", async () => {
  reset({ [`${SIGN_IN}/finish`]: () => refused(401, "passkey_refused") });
  assert.equal(await said(enter()), appWords["app.signIn.passkeyRefused"]);
  reset({ [`${SIGN_IN}/finish`]: () => refused(503, "store_failed") });
  assert.equal(await said(enter()), appWords["app.signIn.passkeyFailed"]);
  reset({ [`${SIGN_IN}/options`]: () => refused(429, "rate_limited", { "Retry-After": "120" }) });
  assert.match(await said(enter()), /Try again in 2\s?m/);
  reset();
  prompt = reject("SecurityError");
  assert.equal(await said(enter()), appWords["app.signIn.passkeyFailed"]);
  reset({ [`POST ${API}/session`]: () => refused(503, "store_failed") });
  assert.equal(await said(openSession("typed", false, hooks)), "store_failed it is");
});

test("a name has 1 to 64 characters, counted as the server does", () => {
  for (const right of ["a", "鑰".repeat(64), "😀".repeat(64)])
    assert.equal(isPasskeyName(right), true, right);
  for (const wrong of ["", "a".repeat(65)]) assert.equal(isPasskeyName(wrong), false, wrong);
});

test("a name that holds the key is found whatever blanks were typed around either", () => {
  for (const [name, key] of [
    ["secret", "secret"],
    ["secret", " secret  "],
    ["  my secret ", "secret\t"],
  ])
    assert.equal(holdsKey(name, key), true, JSON.stringify([name, key]));
  assert.equal(holdsKey("Laptop", "secret"), false);
  assert.equal(holdsKey("My laptop", " "), false);
});
