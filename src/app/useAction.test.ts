import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer } from "../lib/api/fakeServer.testSupport.ts";

// Dynamic imports let fakeServer install location before the client initializes its base URL.
const server = fakeServer();
const { ApiError, ConnectionError, connect, disconnect } = await import("../lib/api/client.ts");
const { clearLogs } = await import("../lib/api/logs.ts");
const { rejectSession } = await import("../lib/session.ts");
const { ConfigChangedError } = await import("../lib/api/config.ts");
const { onDismissNotice, onNotice } = await import("../lib/notify.ts");
const { t } = await import("../lib/i18n.ts");
const { createAction, failureNotice } = await import("./useAction.ts");

const route = { method: "POST", path: "/admin/v0/config/apply" } as const;

function recorder() {
  const seen: string[] = [];
  const stop = onNotice((n) => seen.push(`${n.level}:${n.message}`));
  return { seen, stop };
}

test("one press is one effect: a second run while the first is pending does nothing", async () => {
  const busy: boolean[] = [];
  const run = createAction((b) => busy.push(b), "logs");
  const pending: (() => void)[] = [];
  let calls = 0;
  const work = () => {
    calls++;
    return new Promise<void>((resolve) => pending.push(resolve));
  };
  const first = run(work);
  const second = run(work);
  // Checked before anything settles, so a broken guard fails here instead of waiting forever.
  assert.equal(calls, 1);
  pending.forEach((release) => release());
  assert.equal(await second, false);
  assert.equal(await first, true);
  assert.deepEqual(busy, [true, false]);
  // Once it settled, the next press runs again.
  const again = run(work);
  pending.forEach((release) => release());
  assert.equal(await again, true);
  assert.equal(calls, 2);
});

test("success is a success notice; a failure is an error notice with the server's message", async () => {
  const { seen, stop } = recorder();
  const run = createAction(() => {}, "logs");
  assert.equal(await run(() => Promise.resolve(), "Saved."), true);
  assert.equal(await run(() => Promise.resolve()), true);
  assert.equal(
    await run(
      () => Promise.reject(new ApiError("upstream said no", 502, "bad_gateway", route)),
      "Saved.",
    ),
    false,
  );
  stop();
  assert.deepEqual(seen, ["success:Saved.", "error:upstream said no"]);
});

test("the toast for a changed server copy goes away with the next save that succeeds", async () => {
  const shown: number[] = [];
  const gone: number[] = [];
  const stop = [onNotice((n) => shown.push(n.id)), onDismissNotice((id) => gone.push(id))];
  const run = createAction(() => {}, "logs");
  const changed = new ConfigChangedError("routing/strategy");
  await run(() => Promise.reject(changed));
  // As a page rewords it, keeping the refusal as the cause.
  await run(() => Promise.reject(new Error("changed, try again", { cause: changed })));
  await run(() => Promise.reject(new Error("something else")));
  // Neither a failure nor work that saves nothing takes them down.
  await run(() => Promise.resolve());
  assert.deepEqual(gone, []);
  await run(() => Promise.resolve(), "Saved.");
  assert.deepEqual(gone, shown.slice(0, 2));
  stop.forEach((end) => end());
});

test("another page's success leaves the refusal's toast; the page's next visit still clears it", async () => {
  const shown: number[] = [];
  const gone: number[] = [];
  const stop = [onNotice((n) => shown.push(n.id)), onDismissNotice((id) => gone.push(id))];
  const refused = () => Promise.reject(new ConfigChangedError("routing/strategy"));
  await createAction(() => {}, "config")(refused);
  await createAction(() => {}, "logs")(() => Promise.resolve(), "Logs cleared.");
  assert.deepEqual(gone, []);
  await createAction(() => {}, "config")(() => Promise.resolve(), "Saved.");
  assert.deepEqual(gone, shown.slice(0, 1));
  stop.forEach((end) => end());
});

test("each failure maps to its level and message", () => {
  assert.deepEqual(failureNotice(new ConfigChangedError("routing/strategy")), {
    level: "error",
    message: t("app.action.configChanged"),
  });
  assert.deepEqual(failureNotice(new ConnectionError("timeout")), {
    level: "error",
    message: t("app.connection.timeout"),
  });
  assert.deepEqual(failureNotice(new ConnectionError("unreachable")), {
    level: "error",
    message: t("app.connection.unreachable"),
  });
  assert.deepEqual(failureNotice(new Error("bad JSON")), { level: "error", message: "bad JSON" });
  // The session already told the user, or nobody is left to tell.
  assert.equal(failureNotice(new ApiError("unauthorized", 401, "", route)), null);
  assert.equal(failureNotice(new ConnectionError("session-changed")), null);
  assert.equal(failureNotice(new ConnectionError("signed-out")), null);
});

// Clearing the logs, from the server's answer to the notice, as the Logs page runs it.
async function clearLogsAnswered(answer: () => Response | Promise<Response>) {
  server.answer = answer;
  let signedIn = true;
  connect({
    unauthorized: () => rejectSession(signedIn, () => void (signedIn = false)),
    server() {},
  });
  const { seen, stop } = recorder();
  try {
    const run = createAction(() => {}, "logs");
    assert.equal(await run(clearLogs, t("logs.clear.done")), false);
    return { seen, signedIn };
  } finally {
    stop();
    disconnect();
  }
}

test("a refused write is one error notice with the server's detail", async () => {
  // The bodies of /admin, and a failure without one.
  const answers = [
    [400, "invalid_body", "invalid body", "The server does not accept this value (invalid body)"],
    [403, "forbidden", "remote management disabled", "remote management disabled"],
    [409, "conflict", "the config changed", "the config changed"],
    [
      422,
      "invalid_config",
      "weight must be positive",
      "The server does not accept this value (weight must be positive)",
    ],
    [500, "log_failed", "the store failed", "the store failed"],
    [
      500,
      "store_failed",
      "the store failed",
      "The server could not save the change (the store failed)",
    ],
  ] as const;
  for (const [status, code, detail, shown] of answers) {
    const got = await clearLogsAnswered(() =>
      Response.json({ errors: [{ code, detail }] }, { status }),
    );
    assert.deepEqual(got, { seen: [`error:${shown}`], signedIn: true }, `${status}`);
  }
  const got = await clearLogsAnswered(() => Response.json({}, { status: 503 }));
  assert.deepEqual(got, { seen: ["error:HTTP 503"], signedIn: true });
});

test("a 401 signs out with the rejected-key error notice and no second one", async () => {
  const got = await clearLogsAnswered(() =>
    Response.json({ error: "invalid management key" }, { status: 401 }),
  );
  assert.deepEqual(got, { seen: [`error:${t("app.signIn.rejected")}`], signedIn: false });
});

test("a 401 for a tab already signed out says nothing", () => {
  const { seen, stop } = recorder();
  rejectSession(false, () => assert.fail("there is no session to end"));
  stop();
  assert.deepEqual(seen, []);
});

test("no connection is an error notice saying so", async () => {
  const got = await clearLogsAnswered(() => Promise.reject(new TypeError("fetch failed")));
  assert.deepEqual(got, { seen: [`error:${t("app.connection.unreachable")}`], signedIn: true });
});

test("a write that outlasts its session says nothing, however it ends", async () => {
  connect({ unauthorized() {}, server() {} });
  const { seen, stop } = recorder();
  const run = createAction(() => {}, "logs");
  // As a batch words its failures, by name, after the sign-out cut it short.
  const failed = () => {
    disconnect();
    return Promise.reject(new Error("Could not delete ada@example.com."));
  };
  assert.equal(await run(failed), false);
  connect({ unauthorized() {}, server() {} });
  // Stored just before the sign-out, and another session by now.
  const stored = () => {
    disconnect();
    connect({ unauthorized() {}, server() {} });
    return Promise.resolve();
  };
  assert.equal(await run(stored, "Deleted ada@example.com."), false);
  stop();
  disconnect();
  assert.deepEqual(seen, []);
});
