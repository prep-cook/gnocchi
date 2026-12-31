import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./api/client.ts");
const { usageOf } = await import("./credentials.ts");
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
  // The usage, then the profile, which here names no organization to ask the resets of.
  assert.deepEqual(calls, ["a", "a", "b", "b"]);
  assert.ok(server.sent.every((s) => `${s.method} ${s.url.pathname}` === "POST /admin/v0/probes"));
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
  assert.equal(server.sent.length, 4, "a second round inside 2 minutes sends nothing");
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
  checker.note(list[0], { allowed: { value: false, at } });

  available_count = 1;
  await checker.recheck(list[0]);
  assert.equal(server.sent.length, before + 3);
  const codex = () => usageOf(checker.limits(list[0]));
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
  checker.note(list[0], { allowed });
  assert.deepEqual(usageOf(checker.limits(stored("first")))?.allowed, allowed);

  list[0] = stored("second");
  assert.equal(checker.limits(list[0]), null);
  assert.equal(checker.wait(list[0]), 0);
  await checker.check(list[0]);
  const codex = usageOf(checker.limits(list[0]));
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
  assert.ok(usageOf(checker.limits(list[0])));
});

test("a setting confirmed while a check waits for the resets outlasts the check", async () => {
  const list = [account("s", { provider: "codex" })];
  const checker = createQuotaChecker({ credentials: () => list });
  const usage = { rate_limit: {}, rate_limit_reset_credits: { available_count: 1 } };
  const confirmed = (value: boolean, at: number) =>
    checker.note(list[0], { allowed: { value, at } });
  server.answer = (s) => {
    const isList = (s.body as { url: string }).url.endsWith("/rate-limit-reset-credits");
    if (isList) confirmed(false, 2);
    const body = JSON.stringify(isList ? { credits: [] } : usage);
    return Response.json({ status_code: 200, header: {}, body });
  };
  await checker.check(list[0]);
  confirmed(true, 1);
  await checker.recheck(list[0]);
  assert.deepEqual(usageOf(checker.limits(list[0]))?.allowed, { value: false, at: 2 });
});

/** A checker of one account whose provider answers by the end of the address asked for. */
function checkerOf(a: Credential, answers: Record<string, [number, unknown]>) {
  const urls: string[] = [];
  server.answer = (s) => {
    const { url } = s.body as { url: string };
    urls.push(url);
    const [, answer] = Object.entries(answers).find(([end]) => url.endsWith(end)) ?? [];
    const [status_code, body] = answer ?? [404, {}];
    return Response.json({ status_code, header: {}, body: JSON.stringify(body) });
  };
  return { checker: createQuotaChecker({ credentials: () => [a] }), urls };
}

test("a Claude check reads the plan and the resets; a refused profile fails nothing", async () => {
  const a = account("p");
  const usage: [number, unknown] = [200, { five_hour: { utilization: 40 } }];
  const profile = { organization: { uuid: "org", rate_limit_tier: "default_claude_max_5x" } };
  const full = checkerOf(a, {
    "/oauth/usage": usage,
    "/oauth/profile": [200, profile],
    "?cedar_ember=1&skip_spend=1": [200, { cedar_ember: { eligible: true, grants: [] } }],
  });
  await full.checker.check(a);
  assert.equal(full.urls.length, 3);
  const { plan, organization, resets } = usageOf(full.checker.limits(a)) ?? {};
  assert.deepEqual([plan, organization, resets], ["Max 5x", "org", 0]);

  const refused = checkerOf(a, { "/oauth/usage": usage, "/oauth/profile": [403, {}] });
  await refused.checker.check(a);
  assert.equal(refused.urls.length, 2);
  const reading = refused.checker.reading(a);
  assert.ok(reading && "windows" in reading && !reading.error);
  assert.deepEqual([reading.usage?.plan, reading.usage?.resets], [undefined, undefined]);
});

const summary = (...ids: string[]): [number, unknown] => [
  200,
  { groups: [{ buckets: ids.map((bucketId) => ({ bucketId, remainingFraction: 0.5 })) }] },
];
const QUOTA = "cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary";
const LOAD: [number, unknown] = [
  200,
  { cloudaicompanionProject: "p", currentTier: { id: "free" } },
];

test("an Antigravity check asks the second host only for the Gemini limits that the first left out", async () => {
  const a = account("g1", { provider: "antigravity" });
  const read = async (answers: Record<string, [number, unknown]>) => {
    const { checker, urls } = checkerOf(a, { ":loadCodeAssist": LOAD, ...answers });
    await checker.check(a);
    const reading = checker.reading(a);
    assert.ok(reading && "windows" in reading);
    return [urls.length, reading.windows.map((w) => "text" in w.label && w.label.text)];
  };
  const daily = `https://daily-${QUOTA}`;
  assert.deepEqual(await read({ [daily]: summary("gemini-5h") }), [2, ["gemini-5h"]]);
  const both = { [daily]: summary("3p-5h"), [`https://${QUOTA}`]: summary("3p-5h", "gemini-5h") };
  assert.deepEqual(await read(both), [3, ["3p-5h", "gemini-5h"]]);
  assert.deepEqual(await read({ [daily]: summary("3p-5h") }), [3, ["3p-5h"]]);
  assert.deepEqual(await read({ [`https://${QUOTA}`]: summary("3p-5h") }), [3, ["3p-5h"]]);
  assert.deepEqual(await read({ ":loadCodeAssist": [200, {}] }), [1, []]);
});

test("an account that Google wants verified says so with the link; another refusal does not", async () => {
  const a = account("g2", { provider: "antigravity" });
  const link = "https://accounts.google.com/verify";
  const details = [{ reason: "VALIDATION_REQUIRED", metadata: { validation_url: link } }];
  const error = async (answers: Record<string, [number, unknown]>) => {
    const { checker, urls } = checkerOf(a, answers);
    await checker.check(a);
    return [checker.reading(a)?.error, urls.length];
  };
  const verify: [number, unknown] = [403, { error: { details } }];
  assert.deepEqual(await error({ ":loadCodeAssist": verify }), [{ reason: "verify", link }, 1]);
  const late = { ":loadCodeAssist": LOAD, [QUOTA]: verify };
  assert.deepEqual(await error(late), [{ reason: "verify", link }, 2]);
  const second = {
    ":loadCodeAssist": LOAD,
    [`https://daily-${QUOTA}`]: summary("3p-5h"),
    [`https://${QUOTA}`]: verify,
  };
  assert.deepEqual(await error(second), [{ reason: "verify", link }, 3]);
  const refused = { ":loadCodeAssist": [403, {}] as [number, unknown] };
  assert.deepEqual(await error(refused), [{ reason: "tokenRefused", status: 403 }, 1]);
});

test("an xAI account that may not read its bill has not lost its sign-in", async () => {
  const a = account("x", { provider: "xai" });
  const errorOf = async (body: unknown) => {
    const { checker } = checkerOf(a, { "?format=credits": [403, body], "/billing": [403, body] });
    await checker.check(a);
    return checker.reading(a)?.error;
  };
  assert.deepEqual(await errorOf({ code: "permission_denied" }), { reason: "status", status: 403 });
  for (const bad of [
    { code: "unauthenticated:bad-credentials" },
    { error: "The OAuth2 access token could not be validated." },
  ])
    assert.deepEqual(await errorOf(bad), { reason: "tokenRefused", status: 403 });
});

test("an Antigravity check whose session ends at the first host does not ask the second", async () => {
  const a = account("g3", { provider: "antigravity" });
  const { checker, urls } = checkerOf(a, { ":loadCodeAssist": LOAD });
  const { answer } = server;
  server.answer = (s) => {
    if (urls.length === 1) connect({ unauthorized() {}, server() {} });
    return answer(s);
  };
  await checker.check(a);
  assert.equal(urls.length, 2);
  assert.equal(checker.reading(a), undefined);
});

test("a request that succeeds takes back a verification, but no other failure of the check", async () => {
  const a = account("g3", { provider: "antigravity" });
  const errorAfter = async (body: unknown) => {
    const { checker } = checkerOf(a, { ":loadCodeAssist": [403, body] });
    await checker.check(a);
    checker.verified(a);
    return checker.limits(a)?.error;
  };
  const details = [{ reason: "VALIDATION_REQUIRED" }];
  assert.equal(await errorAfter({ error: { details } }), undefined);
  assert.deepEqual(await errorAfter({}), { reason: "tokenRefused", status: 403 });
});

test("a further limit is not taken for a main one that a request reported since", async () => {
  const observed_at = new Date(Date.now() + 60_000).toISOString();
  const signals = { "x-codex-primary-used-percent": "2", "x-codex-primary-window-minutes": "300" };
  const a = account("f1", { provider: "codex", quota: { observed_at, signals } });
  const limit = { primary_window: { used_percent: 90, limit_window_seconds: 18_000 } };
  const { checker } = checkerOf(a, {
    "/wham/usage": [200, { rate_limit: limit, code_review_rate_limit: limit }],
  });
  await checker.check(a);
  const limits = checker.limits(a);
  assert.ok(limits && "windows" in limits);
  assert.deepEqual(
    limits.windows.map((w) => w.used),
    [2, 90],
  );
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
  // The check under way still asks for the plan.
  const asked = server.sent.slice(before).map((s) => (s.body as { auth_index: string }).auth_index);
  assert.deepEqual(asked, ["e", "e"], "the queued check sends nothing");
  assert.equal(reads, readsAtStop, "the queued check reads no source");
  assert.equal(checker.pending(list[1]), undefined);
});
