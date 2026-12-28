import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer, type Sent } from "./api/fakeServer.testSupport.ts";

const server = fakeServer("http://cpa.test/router/management.html");
// Dynamic imports let fakeServer install location before the client initializes its base URL.
const { request, ConnectionError } = await import("./api/client.ts");
const { routes } = await import("./api/routes.ts");
const {
  cancelSignIns,
  closeSession,
  openSession,
  rejectSession,
  restoreRefusal,
  resumeSession,
  revokeSession,
  SignInError,
} = await import("./session.ts");
const { notify, onDismissNotice, onNotice } = await import("./notify.ts");
const { loadLocale, setLocale, t } = await import("./i18n.ts");
const catalog = (await import("../i18n/app.ts")).default;
const zhTW = (await import("../i18n/zh-TW/app.ts")).default;

const hooks = { unauthorized() {}, server() {} };
const SESSION = "/router/admin/v0/session";
const TOKEN = "cooker-dashboard-token:/router/";
/** A sign-in's answer. */
const opened = (token = "token") => Response.json({ dashboard_token: token });
/** A refusal in the format of /admin/v0. */
const refused = (status: number, detail: string) =>
  Response.json({ errors: [{ status, detail }] }, { status });
const line = (s: Sent) => `${s.method} ${s.url.pathname}`;
/** How the session routes answer where a test names no answer of its own. */
const accepted: Record<string, () => Response> = {
  GET: () => new Response(null, { status: 204 }),
  POST: () => opened(),
  DELETE: () => new Response(null, { status: 204 }),
};
/** The server's answers: the session routes by method, everything else 200. */
const answers =
  (session: Partial<Record<string, () => Response | Promise<Response>>>) => (s: Sent) =>
    s.url.pathname === SESSION ? (session[s.method] ?? accepted[s.method])() : Response.json({});
const signedOutNow = () =>
  assert.rejects(
    request(routes.readConfig),
    (e) => e instanceof ConnectionError && e.reason === "signed-out",
  );

const refusal = async (answer: () => Response | Promise<Response>) => {
  server.answer = answers({ POST: answer });
  const error = await openSession("guess", false, hooks).catch((e: unknown) => e);
  assert.ok(error instanceof SignInError);
  return error.message;
};

test("each refused sign-in names what to change, and leaves the tab signed out", async () => {
  setLocale("en");
  assert.equal(
    await refusal(() => refused(401, "invalid management key")),
    catalog.en["app.signIn.wrongKey"],
  );
  await signedOutNow();
  assert.equal(
    await refusal(() =>
      refused(403, "management key not set: start the server with CK_MANAGEMENT_PASSWORD"),
    ),
    catalog.en["app.signIn.apiOff"],
  );
  assert.equal(
    await refusal(() => refused(403, "remote management disabled")),
    catalog.en["app.signIn.remoteDisabled"],
  );
  assert.equal(
    await refusal(() => refused(403, "IP banned due to too many failed attempts")),
    t("app.signIn.banned", { message: "IP banned due to too many failed attempts" }),
  );
  assert.equal(
    await refusal(() => Promise.reject(new TypeError("Failed to fetch"))),
    catalog.en["app.connection.unreachable"],
  );
});

test("a key accepted without a kept cookie says so", async () => {
  server.answer = answers({
    GET: () => refused(401, "invalid or expired session"),
  });
  const error = await openSession("secret", false, hooks).catch((e: unknown) => e);
  assert.ok(error instanceof SignInError);
  assert.equal(error.message, catalog.en["app.signIn.cookieBlocked"]);
  await signedOutNow();
});

test("a check given up through its signal counts as unreachable", async () => {
  server.answer = answers({});
  const error = await openSession("guess", false, hooks, AbortSignal.abort()).catch(
    (e: unknown) => e,
  );
  assert.ok(error instanceof SignInError);
  assert.equal(error.message, catalog.en["app.connection.unreachable"]);
  await signedOutNow();
});

test("the help follows the chosen language", async () => {
  await loadLocale("zh-TW");
  setLocale("zh-TW");
  assert.equal(
    await refusal(() => refused(403, "management key not set")),
    zhTW["zh-TW"]["app.signIn.apiOff"],
  );
  setLocale("en");
});

test("the key goes once, to the session route; every later request rides the cookie", async () => {
  server.sent.length = 0;
  server.answer = answers({});
  await openSession("secret", true, hooks);
  const [signIn, check, ...later] = server.sent;
  assert.equal(line(signIn), `POST ${SESSION}`);
  assert.equal(signIn.headers.Authorization, "Bearer secret");
  assert.deepEqual(signIn.body, { remember: true, path: "/router/" });
  assert.equal(line(check), `GET ${SESSION}`);
  assert.deepEqual(later, [], "the page asks the server nothing it does not show");
  assert.equal(check.headers.Authorization, undefined);
  assert.equal(check.credentials, "same-origin");
  await request(routes.readConfig);
  assert.equal(server.sent.at(-1)?.headers.Authorization, undefined);
});

test("a load resumes the session without a key, or fails without one", async () => {
  closeSession();
  server.stored.set(TOKEN, "stale");
  server.sent.length = 0;
  server.answer = answers({
    GET: () => refused(401, "invalid or expired session"),
  });
  await assert.rejects(resumeSession(hooks), SignInError);
  assert.deepEqual(server.sent.map(line), [`GET ${SESSION}`], "no key, no counted attempt");
  await signedOutNow();

  server.stored.set(TOKEN, "kept");
  server.answer = answers({});
  await resumeSession(hooks);
  assert.equal(
    server.sent.filter((s) => s.method === "POST" && s.url.pathname === SESSION).length,
    0,
  );
  await request(routes.readConfig);
});

test("the token is kept at sign-in, sent on every request and dropped at sign-out", async () => {
  closeSession();
  server.stored.clear();
  server.sent.length = 0;
  server.answer = answers({ POST: () => opened("from-sign-in") });
  await openSession("secret", false, hooks);
  assert.deepEqual([...server.stored], [[TOKEN, "from-sign-in"]]);
  await request(routes.readConfig);
  await revokeSession();
  assert.equal(server.stored.size, 0);
  // Before the sign-in any value does; from its answer on, the token.
  assert.deepEqual(
    server.sent.map((s) => [s.method, s.headers["X-Ck-Dashboard"]]),
    [
      ["POST", "1"],
      ["GET", "from-sign-in"],
      ["GET", "from-sign-in"],
      ["DELETE", "from-sign-in"],
    ],
  );
  for (const sent of server.sent) assert.ok(!sent.url.href.includes("from-sign-in"));
  closeSession();
});

test("a tab without a token does not ask the server about a session", async () => {
  closeSession();
  server.stored.clear();
  server.sent.length = 0;
  server.answer = answers({});
  const error = await resumeSession(hooks).catch((e: unknown) => e);
  assert.ok(error instanceof SignInError);
  assert.equal(restoreRefusal(error), "");
  assert.deepEqual(server.sent, []);
  await signedOutNow();
});

test("a sign-out elsewhere during the check cancels the sign-in and ends its session", async () => {
  closeSession();
  server.sent.length = 0;
  let resolveCheck!: (response: Response) => void;
  server.answer = answers({
    GET: () => new Promise<Response>((resolve) => (resolveCheck = resolve)),
  });
  const pending = openSession("secret", false, hooks);
  await new Promise((resolve) => setTimeout(resolve, 0));
  cancelSignIns();
  resolveCheck(new Response(null, { status: 204 }));
  await assert.rejects(pending, (e) => {
    assert.ok(e instanceof SignInError);
    assert.equal(e.message, t("app.signIn.signedOutElsewhere"));
    return true;
  });
  await signedOutNow();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(
    server.sent.map(line),
    [`POST ${SESSION}`, `GET ${SESSION}`, `DELETE ${SESSION}`],
    "the cookie may have been stored after the other tab's revocation went out",
  );
});

test("a sign-in answered after a sign-out elsewhere ends the session it set", async () => {
  closeSession();
  server.sent.length = 0;
  let answerSignIn!: (response: Response) => void;
  server.answer = answers({
    POST: () => new Promise<Response>((resolve) => (answerSignIn = resolve)),
  });
  const heard = await heardDuring(async () => {
    const pending = openSession("secret", false, hooks);
    await new Promise((resolve) => setTimeout(resolve, 0));
    cancelSignIns();
    answerSignIn(opened());
    await assert.rejects(pending, (e) => {
      assert.ok(e instanceof SignInError);
      assert.equal(e.message, t("app.signIn.signedOutElsewhere"));
      return true;
    });
  });
  await signedOutNow();
  assert.deepEqual(server.sent.map(line), [`POST ${SESSION}`, `DELETE ${SESSION}`]);
  const revocation = server.sent[1];
  // Its token was never stored, and a revocation takes any value.
  assert.equal(revocation.headers["X-Ck-Dashboard"], "1");
  assert.equal(revocation.headers.Authorization, undefined);
  assert.deepEqual(heard, [], "the other tabs already signed out");
  assert.equal(server.stored.size, 0);
});

/** What the other tabs hear on the sign-out channel while `work` runs. */
async function heardDuring(work: (heard: string[]) => Promise<void>) {
  const heard: string[] = [];
  const otherTab = new BroadcastChannel("cooker.session:/router/");
  otherTab.onmessage = (event: MessageEvent) => heard.push(String(event.data));
  try {
    await work(heard);
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    otherTab.close();
  }
  return heard;
}

test("a sign-out tells the other tabs only after the server confirmed it", async () => {
  server.sent.length = 0;
  let confirm!: (response: Response) => void;
  server.answer = answers({
    DELETE: () => new Promise<Response>((resolve) => (confirm = resolve)),
  });
  const heard = await heardDuring(async (heard) => {
    const out = revokeSession();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(server.sent.map(line), [`DELETE ${SESSION}`]);
    assert.deepEqual(heard, [], "nothing is told while the DELETE is pending");
    confirm(new Response(null, { status: 204 }));
    await out;
  });
  assert.deepEqual(heard, ["signed-out"]);
  // A 401 means the session had already ended: signed out all the same.
  server.answer = answers({
    DELETE: () => refused(401, "invalid or expired session"),
  });
  assert.deepEqual(await heardDuring(() => revokeSession()), ["signed-out"]);
});

test("a sign-out the server did not confirm fails and tells no tab", async () => {
  for (const answer of [
    () => Promise.reject(new TypeError("Failed to fetch")),
    () => refused(403, "cross-site request refused"),
    () => new Response(null, { status: 502 }),
  ]) {
    server.answer = answers({ DELETE: answer });
    server.stored.set(TOKEN, "live");
    const heard = await heardDuring(() => assert.rejects(revokeSession()));
    assert.deepEqual(heard, []);
    assert.equal(server.stored.get(TOKEN), "live", "the session may still be live");
  }
});

test("a revocation waits for the sign-out's last requests, and a sign-in waits for it", async () => {
  server.sent.length = 0;
  server.answer = answers({});
  let finish!: () => void;
  const last = new Promise<void>((resolve) => (finish = resolve));
  void revokeSession(last);
  const signIn = openSession("secret", false, hooks);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(server.sent.length, 0, "nothing goes out before the last request settles");
  finish();
  await signIn;
  assert.deepEqual(server.sent.slice(0, 3).map(line), [
    `DELETE ${SESSION}`,
    `POST ${SESSION}`,
    `GET ${SESSION}`,
  ]);
  assert.equal(server.sent[0].headers.Authorization, undefined);
});

test("on page load only a refused host name has something to say on the sign-in form", async () => {
  setLocale("en");
  const onLoad = async (answer: () => Response | Promise<Response>) => {
    server.stored.set(TOKEN, "held");
    server.answer = answers({ GET: answer });
    return restoreRefusal(await resumeSession(hooks).catch((e: unknown) => e));
  };
  // The server's text.
  const refusal =
    "management does not answer to this host name: open it by IP address or localhost, or add the name to management.allowed-hosts";
  assert.equal(await onLoad(() => refused(403, refusal)), refusal);
  assert.equal(await onLoad(() => new Response(null, { status: 401 })), "");
  assert.equal(await onLoad(() => refused(503, refusal)), "");
  assert.equal(await onLoad(() => refused(403, "remote management disabled")), "");
  assert.equal(await onLoad(() => Promise.reject(new TypeError("offline"))), "");
});

test("a new sign-in clears the message that the last session ended", async () => {
  const shown = new Map<number, string>();
  onNotice(({ id, message }) => shown.set(id, message));
  onDismissNotice((id) => shown.delete(id));
  const said = () => [...shown.values()].includes(t("app.signIn.rejected"));
  server.answer = answers({});
  await openSession("secret", false, hooks);
  rejectSession(true, closeSession);
  assert.equal(said(), true);
  server.answer = answers({
    POST: () => Response.json({ error: "invalid management key" }, { status: 401 }),
  });
  await assert.rejects(openSession("guess", false, hooks), SignInError);
  assert.equal(said(), true, "a refused key leaves it");
  server.answer = answers({});
  await openSession("secret", false, hooks);
  assert.equal(said(), false);
});

test("a sign-in whose check fails ends the session it opened", async () => {
  closeSession();
  for (const answer of [
    () => refused(503, "starting"),
    () => Promise.reject(new TypeError("Failed to fetch")),
  ]) {
    server.sent.length = 0;
    server.answer = answers({ GET: answer });
    await assert.rejects(openSession("secret", false, hooks), SignInError);
    assert.deepEqual(server.sent.map(line), [
      `POST ${SESSION}`,
      `GET ${SESSION}`,
      `DELETE ${SESSION}`,
    ]);
    assert.equal(server.stored.size, 0);
    await signedOutNow();
  }
});

test("ending the session takes down every notice it left", async () => {
  const shown = new Set<number>();
  const stop = [onNotice((n) => shown.add(n.id)), onDismissNotice((id) => shown.delete(id))];
  server.answer = answers({});
  await openSession("secret", false, hooks);
  notify("error", "Could not delete ada@example.com.");
  notify("success", "Saved.");
  assert.equal(shown.size, 2);
  closeSession();
  assert.equal(shown.size, 0);
  stop.forEach((end) => end());
});
