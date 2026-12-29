import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./api/client.ts");
const { codexOf } = await import("./credentials.ts");
const { createQuotaChecker, quotaErrorText } = await import("./quota.ts");
connect({ unauthorized() {}, server() {} });

const account = (auth_index: string, extra: Partial<Credential> = {}) =>
  ({
    name: `${auth_index}.json`,
    auth_index,
    provider: "claude",
    disabled: false,
    quota: { signals: {} },
    ...extra,
  }) as Credential;

test("quota checks: button-driven, one at a time, each account at most once per 2 minutes", async () => {
  const list = [account("a"), account("b"), account("c", { disabled: true })];
  const checker = createQuotaChecker({ credentials: () => list });
  let open = 0,
    peak = 0;
  server.answer = () => {
    peak = Math.max(peak, ++open);
    return new Promise<Response>((r) =>
      setTimeout(() => {
        open--;
        r(
          Response.json({
            status_code: 200,
            header: {},
            body: JSON.stringify({ five_hour: { utilization: 40, resets_at: "" } }),
          }),
        );
      }, 5),
    );
  };
  assert.equal(server.sent.length, 0, "nothing is read until a check is asked for");

  checker.check(list[0]);
  checker.check(list[0]);
  assert.equal(checker.pending(list[0]), "queued");
  assert.equal(checker.wait(list[0]), 120_000);
  await checker.checkAll(list);

  const calls = server.sent.map((s) => (s.body as { auth_index: string }).auth_index);
  assert.deepEqual(calls, ["a", "b"]);
  assert.deepEqual(
    server.sent.map((s) => `${s.method} ${s.url.pathname}`),
    ["POST /admin/v0/probes", "POST /admin/v0/probes"],
  );
  assert.equal(peak, 1);
  assert.deepEqual(server.sent[0].body, {
    auth_index: "a",
    method: "GET",
    url: "https://api.anthropic.com/api/oauth/usage",
    header: {
      Authorization: "Bearer $TOKEN$",
      "Content-Type": "application/json",
      "anthropic-beta": "oauth-2025-04-20",
      "User-Agent": "claude-cli/2.1.280 (external, cli)",
    },
  });
  const reading = checker.limits(list[0]);
  assert.ok(reading && "windows" in reading && reading.windows[0].used === 40);
  assert.ok(checker.wait(list[0]) > 119_000);
  await checker.checkAll(list);
  assert.equal(server.sent.length, 2, "a second round inside 2 minutes sends nothing");
  assert.ok(checker.wait(list[0], Date.now() + 120_000) === 0);
});

test("a queued check nobody wants any more asks the provider nothing", async () => {
  const list = [account("unwanted")];
  const checker = createQuotaChecker({ credentials: () => list });
  const sent = server.sent.length;
  await checker.check(list[0], () => false);
  assert.equal(server.sent.length, sent);
  assert.equal(checker.pending(list[0]), undefined);
  assert.equal(checker.wait(list[0]), 0);
});

test("a refused token keeps its status code next to the last known limits", async () => {
  const list = [
    account("d", {
      quota: {
        observed_at: "2026-10-02T12:00:00Z",
        signals: { "anthropic-ratelimit-unified-5h-utilization": "0.5" },
      },
    }),
  ];
  const checker = createQuotaChecker({ credentials: () => list });
  server.answer = () => Response.json({ status_code: 401, header: {}, body: "" });
  await checker.checkAll(list);
  const reading = checker.limits(list[0]);
  assert.ok(reading && "windows" in reading && reading.windows[0].used === 50);
  assert.equal(checker.reading(list[0])?.code, 401);
  assert.deepEqual(checker.reading(list[0])?.error, { reason: "tokenRefused", status: 401 });
});

test("a window that a request reported after the check shows the newer value", async () => {
  const signals = {
    "x-codex-primary-used-percent": "2",
    "x-codex-primary-window-minutes": "300",
    "x-codex-primary-reset-at": "1893456000",
  };
  const reported = (at: number) => {
    const observed_at = new Date(at).toISOString();
    return account("w", { provider: "codex", quota: { observed_at, signals } });
  };
  const list = [reported(Date.now() - 60_000)];
  const checker = createQuotaChecker({ credentials: () => list });
  const rate_limit = {
    primary_window: { used_percent: 90, limit_window_seconds: 18_000 },
    secondary_window: { used_percent: 40, limit_window_seconds: 604_800 },
  };
  server.answer = () =>
    Response.json({ status_code: 200, header: {}, body: JSON.stringify({ rate_limit }) });
  await checker.checkAll(list);
  const used = (a: Credential) => {
    const limits = checker.limits(a);
    return limits && "windows" in limits ? limits.windows.map((w) => w.used) : [];
  };
  assert.deepEqual(used(list[0]), [90, 40], "an older report changes nothing");

  const later = reported(Date.now() + 60_000);
  assert.deepEqual(used(later), [2, 40], "a window the report does not name keeps its value");
  const limits = checker.limits(later);
  assert.ok(limits && "windows" in limits);
  assert.equal(limits.windows[0].reset, "2030-01-01T00:00:00.000Z");
});

test("a newer window without its length replaces the checked one and keeps its title", async () => {
  const signals = {
    "x-codex-primary-used-percent": "2",
    "x-codex-secondary-used-percent": "3",
  };
  const observed_at = new Date(Date.now() + 60_000).toISOString();
  const list = [account("l", { provider: "codex", quota: { observed_at, signals } })];
  const checker = createQuotaChecker({ credentials: () => list });
  const rate_limit = {
    primary_window: { used_percent: 90, limit_window_seconds: 18_000 },
    secondary_window: { used_percent: 40, limit_window_seconds: 604_800 },
  };
  server.answer = () =>
    Response.json({ status_code: 200, header: {}, body: JSON.stringify({ rate_limit }) });
  await checker.checkAll(list);
  const limits = checker.limits(list[0]);
  assert.ok(limits && "windows" in limits);
  assert.deepEqual(
    limits.windows.map((w) => [w.label, w.used]),
    [
      [{ name: "fiveHourLimit" }, 2],
      [{ name: "weeklyLimit" }, 3],
    ],
  );
});

test("a Codex check asks for the resets only where there are some; a recheck passes the wait", async () => {
  const list = [account("r", { provider: "codex" })];
  const checker = createQuotaChecker({ credentials: () => list });
  let available_count = 0;
  let isListed = true;
  const credits = [{ id: "one", status: "available", expires_at: "2099-01-01T00:00:00Z" }];
  server.answer = (s) => {
    const isList = (s.body as { url: string }).url.endsWith("/rate-limit-reset-credits");
    const usage = { rate_limit: {}, rate_limit_reset_credits: { available_count } };
    return Response.json({
      status_code: isList && !isListed ? 500 : 200,
      header: {},
      body: JSON.stringify(isList ? { credits } : usage),
    });
  };
  const before = server.sent.length;
  await checker.check(list[0]);
  assert.equal(server.sent.length, before + 1);
  const at = Date.now();
  checker.noteCodex(list[0], { allowed: { value: false, at } });

  available_count = 1;
  await checker.recheck(list[0]);
  assert.equal(server.sent.length, before + 3);
  const codex = () => codexOf(checker.limits(list[0]));
  assert.equal(codex()?.resets, 1);
  assert.deepEqual(codex()?.list, [{ id: "one", expires: Date.parse("2099-01-01T00:00:00Z") }]);
  assert.deepEqual(codex()?.allowed, { value: false, at }, "what was confirmed outlives a check");

  isListed = false;
  await checker.recheck(list[0]);
  assert.deepEqual([codex()?.resets, codex()?.list], [1, undefined]);
  assert.equal(checker.reading(list[0])?.error, undefined, "the check itself did not fail");
});

test("another account stored in the same file takes over nothing read of the first", async () => {
  const stored = (chatgpt_account_id: string) =>
    account("same", { provider: "codex", id_token: { chatgpt_account_id } });
  const list = [stored("first")];
  const checker = createQuotaChecker({ credentials: () => list });
  const body = JSON.stringify({ rate_limit: {} });
  server.answer = () => Response.json({ status_code: 200, header: {}, body });
  await checker.check(list[0]);
  const allowed = { value: false, at: 1 };
  checker.noteCodex(list[0], { allowed });
  assert.deepEqual(codexOf(checker.limits(stored("first")))?.allowed, allowed);

  list[0] = stored("second");
  assert.equal(checker.limits(list[0]), null);
  assert.equal(checker.wait(list[0]), 0);
  await checker.check(list[0]);
  const codex = codexOf(checker.limits(list[0]));
  assert.ok(codex);
  assert.equal(codex.allowed, undefined);
});

test("the check after a reset reads an account that is switched off, any other does not", async () => {
  const list = [account("off", { provider: "codex", disabled: true })];
  const checker = createQuotaChecker({ credentials: () => list });
  const body = JSON.stringify({ rate_limit: {} });
  server.answer = () => Response.json({ status_code: 200, header: {}, body });
  const before = server.sent.length;
  await checker.check(list[0]);
  assert.equal(server.sent.length, before);
  await checker.recheck(list[0]);
  assert.equal(server.sent.length, before + 1);
  assert.ok(codexOf(checker.limits(list[0])));
});

test("a setting confirmed while a check waits for the resets outlasts the check", async () => {
  const list = [account("s", { provider: "codex" })];
  const checker = createQuotaChecker({ credentials: () => list });
  const usage = { rate_limit: {}, rate_limit_reset_credits: { available_count: 1 } };
  const confirmed = (value: boolean, at: number) =>
    checker.noteCodex(list[0], { allowed: { value, at } });
  server.answer = (s) => {
    const isList = (s.body as { url: string }).url.endsWith("/rate-limit-reset-credits");
    if (isList) confirmed(false, 2);
    const body = JSON.stringify(isList ? { credits: [] } : usage);
    return Response.json({ status_code: 200, header: {}, body });
  };
  await checker.check(list[0]);
  confirmed(true, 1);
  await checker.recheck(list[0]);
  assert.deepEqual(codexOf(checker.limits(list[0]))?.allowed, { value: false, at: 2 });
});

test("a failed read is a code with its status, never a sentence", async () => {
  const codex = { provider: "codex", id_token: { chatgpt_account_id: "acct-h" } };
  const list = [account("g"), account("h", codex)];
  const checker = createQuotaChecker({ credentials: () => list });
  server.answer = (s) =>
    Response.json({
      status_code: s.body && JSON.stringify(s.body).includes("chatgpt") ? 500 : 403,
      header: {},
      body: "",
    });
  const before = server.sent.length;
  await checker.checkAll(list);
  const sent = server.sent[before + 1].body as { header: Record<string, string> };
  assert.equal(sent.header["Chatgpt-Account-Id"], "acct-h");
  assert.deepEqual(checker.reading(list[0])?.error, { reason: "usageDenied", status: 403 });
  assert.deepEqual(checker.reading(list[1])?.error, { reason: "status", status: 500 });
});

test("an answer that is not usage data is malformed; an ended session records nothing", async () => {
  const list = [account("m"), account("n")];
  const checker = createQuotaChecker({ credentials: () => list });
  server.answer = () => Response.json({ status_code: 200, header: {}, body: "<html>" });
  await checker.checkAll([list[0]]);
  assert.deepEqual(checker.reading(list[0])?.error, { reason: "malformed" });

  // A new session starts while the request is out: its answer belongs to the old one.
  server.answer = () => {
    connect({ unauthorized() {}, server() {} });
    return Response.json({ status_code: 401, header: {}, body: "" });
  };
  await checker.checkAll([list[1]]);
  assert.equal(checker.reading(list[1]), undefined);
});

test("a refusal of this server keeps its code, and the page words it", async () => {
  const list = [account("s")];
  const checker = createQuotaChecker({ credentials: () => list });
  server.answer = () =>
    Response.json(
      { errors: [{ code: "request_failed", detail: "request failed" }] },
      { status: 502 },
    );
  await checker.checkAll(list);
  const error = checker.reading(list[0])?.error;
  assert.ok(error);
  assert.deepEqual(error, {
    reason: "failed",
    code: "request_failed",
    detail: "request failed",
  });
  assert.equal(quotaErrorText(error), "The server's request to the remote server failed.");
});

test("a stopped checker drops its queue: no source read and no request after stop", async () => {
  const list = [account("e"), account("f")];
  let reads = 0;
  const checker = createQuotaChecker({
    credentials: () => (reads++, list),
  });
  const ok = () => Response.json({ status_code: 200, header: {}, body: "{}" });
  let answer!: () => void;
  const before = server.sent.length;
  // The first request waits for the test; any later one is answered at once.
  server.answer = () =>
    server.sent.length > before + 1
      ? ok()
      : new Promise<Response>((r) => {
          answer = () => r(ok());
        });
  checker.check(list[0]);
  const done = checker.check(list[1]);
  while (server.sent.length === before) await new Promise((r) => setTimeout(r, 1));
  checker.stop();
  const readsAtStop = reads;
  answer();
  await done;
  assert.equal(server.sent.length, before + 1, "the queued check sends nothing");
  assert.equal(reads, readsAtStop, "the queued check reads no source");
  assert.equal(checker.pending(list[1]), undefined);
});
