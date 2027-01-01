import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import { fakeServer } from "./api/fakeServer.testSupport.ts";
import type { Limits } from "./credentials.ts";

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

/** A checker of the accounts that `credentials` lists, where `reread` has the list read again. */
const checkerFor = (credentials: () => Credential[], reread = () => {}) =>
  createQuotaChecker({ credentials, reread: () => Promise.resolve(reread()) });

test("quota checks: button-driven, one at a time, each account at most once per 2 minutes", async () => {
  const list = [account("a"), account("b"), account("c", { disabled: true })];
  const checker = checkerFor(() => list);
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
  const checker = checkerFor(() => list);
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
  const checker = checkerFor(() => list);
  server.answer = () => Response.json({ status_code: 401, header: {}, body: "" });
  await checker.checkAll(list);
  const reading = checker.limits(list[0]);
  assert.ok(reading && "windows" in reading && reading.windows[0].used === 50);
  assert.deepEqual(checker.limits(list[0])?.error, { reason: "tokenRefused", status: 401 });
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
  const checker = checkerFor(() => list);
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
  const checker = checkerFor(() => list);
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
  const checker = checkerFor(() => list);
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
  assert.equal(checker.limits(list[0])?.error, undefined, "the check itself did not fail");
});

test("another account stored in the same file takes over nothing read of the first", async () => {
  const stored = (chatgpt_account_id: string) =>
    account("same", { provider: "codex", id_token: { chatgpt_account_id } });
  const list = [stored("first")];
  const checker = checkerFor(() => list);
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
  const checker = checkerFor(() => list);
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
  const checker = checkerFor(() => list);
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
  return { checker: checkerFor(() => [a]), urls };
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
  const reading = refused.checker.limits(a);
  assert.ok(reading && "windows" in reading && !reading.error);
  assert.deepEqual([reading.usage?.plan, reading.usage?.resets], [undefined, undefined]);
});

/** An account whose limits the server reads, with `used` percent as of `at` in the list. */
const reported = (auth_index: string, used?: number, at = 0) =>
  account(auth_index, {
    id: auth_index,
    provider: "xai",
    supports_quota: true,
    ...(used !== undefined && { reported_quota: quotaOf(used, at) }),
  });
const quotaOf = (used: number, at: number) => ({
  observed_at: new Date(at).toISOString(),
  server_time_offset_ms: 0,
  summary: [],
  subscription: { plan: "SuperGrok", tier_id: "", tier_name: "" },
  groups: [
    {
      display_name: "",
      buckets: [{ description: "", window: "weekly", remaining_fraction: 1 - used / 100 }],
    },
  ],
});
const usedOf = (limits: Limits) =>
  limits && "windows" in limits ? limits.windows.map((w) => w.used) : null;

test("what the server reads of an account shows without a check; after one the list is read again", async () => {
  const a = reported("x 1", 30);
  let list = [a];
  // The list tells another number than the answer of the check, which is not kept.
  const checker = checkerFor(
    () => list,
    () => (list = [reported("x 1", 50)]),
  );
  const before = server.sent.length;
  assert.deepEqual(usedOf(checker.limits(a)), [30]);
  assert.equal(usageOf(checker.limits(a))?.plan, "SuperGrok");
  assert.equal(server.sent.length, before);

  server.answer = () => Response.json(quotaOf(40, Date.now()));
  assert.deepEqual(usedOf((await checker.check(a)) ?? null), [50]);
  const sent = server.sent.slice(before).map((s) => `${s.method} ${s.url.pathname}`);
  assert.deepEqual(sent, ["POST /admin/v0/credentials/x%201/quota/fetch"]);
  assert.deepEqual(usedOf(checker.limits(a)), [30], "the limits are those of the list alone");
});

test("an account that nothing can read leaves the check of the others on", async () => {
  const [a, other] = [reported("n1"), reported("n2")];
  const checker = await failed(a, "quota.no_provider", {}, 501);
  assert.equal(checker.limits(a)?.error?.reason, "failed");
  assert.ok(checker.canCheck(other));
});

test("an account whose limits the server cannot read is not checked", async () => {
  const a = { ...reported("x2"), supports_quota: undefined };
  const checker = checkerFor(() => [a]);
  assert.equal(checker.hasSource(a), false);
  const before = server.sent.length;
  await checker.checkAll([a]);
  assert.equal(server.sent.length, before);
});

/** What a check records where the server answers the error `code`. */
async function failed(a: Credential, code: string, more = {}, status = 502) {
  const checker = checkerFor(() => [a]);
  server.answer = () =>
    Response.json({ errors: [{ code, detail: "no answer", ...more }] }, { status });
  await checker.check(a);
  return checker;
}

test("each reason why the server read no limits is told, beside the last ones, until the next check", async () => {
  const a = reported("x3", 30, Date.now() - 60_000);
  const errorOf = async (code: string, more = {}) => {
    const limits = (await failed(a, code, more)).limits(a);
    assert.deepEqual(usedOf(limits), [30]);
    return limits?.error;
  };
  const link = "https://accounts.google.com/verify";
  const verify = "quota.verification_required";
  assert.deepEqual(await errorOf("quota.token_refused"), { reason: "tokenRefused" });
  assert.deepEqual(await errorOf(verify, { verify: link }), { reason: "verify", link });
  for (const other of ["https://accounts.google.com.example/", "https://x@example.com/", undefined])
    assert.deepEqual(await errorOf(verify, { verify: other }), {
      reason: "verify",
      link: undefined,
    });
  const detail = "provider returned HTTP 503";
  const status = await errorOf("quota.provider_status", { detail });
  assert.deepEqual(status, { reason: "status", status: 503 });
  const probe = await errorOf("quota.probe_failed");
  assert.ok(probe);
  assert.match(quotaErrorText(probe), /^The server could not read the quota/);

  const first = await failed(reported("x4"), "quota.token_refused");
  const error = { reason: "tokenRefused" };
  assert.deepEqual(first.limits(reported("x4")), { error });
  // The server has read some by itself since: the failure is still that of the last check.
  const later = reported("x4", 50, Date.now());
  assert.deepEqual([usedOf(first.limits(later)), first.limits(later)?.error], [[50], error]);
  server.answer = () => Response.json(quotaOf(50, Date.now()));
  await first.recheck(later);
  assert.equal(first.limits(later)?.error, undefined);
});

test("a request that succeeds takes back a verification, but no other failure of the check", async () => {
  const a = reported("x5");
  const errorAfter = async (code: string) => {
    const checker = await failed(a, code);
    checker.verified(a);
    return checker.limits(a)?.error;
  };
  assert.equal(await errorAfter("quota.verification_required"), undefined);
  assert.deepEqual(await errorAfter("quota.token_refused"), { reason: "tokenRefused" });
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
  const checker = checkerFor(() => list);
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
  assert.deepEqual(checker.limits(list[0])?.error, { reason: "usageDenied", status: 403 });
  assert.deepEqual(checker.limits(list[1])?.error, { reason: "status", status: 500 });
});

test("an answer that is not usage data is malformed; an ended session records nothing", async () => {
  const list = [account("m"), account("n")];
  const checker = checkerFor(() => list);
  server.answer = () => Response.json({ status_code: 200, header: {}, body: "<html>" });
  await checker.checkAll([list[0]]);
  assert.deepEqual(checker.limits(list[0])?.error, { reason: "malformed" });

  // A new session starts while the request is out: its answer belongs to the old one.
  server.answer = () => {
    connect({ unauthorized() {}, server() {} });
    return Response.json({ status_code: 401, header: {}, body: "" });
  };
  await checker.checkAll([list[1]]);
  assert.equal(checker.limits(list[1]), null);
});

test("a refusal of this server keeps its code, and the page words it", async () => {
  const list = [account("s")];
  const checker = checkerFor(() => list);
  server.answer = () =>
    Response.json(
      { errors: [{ code: "request_failed", detail: "request failed" }] },
      { status: 502 },
    );
  await checker.checkAll(list);
  const error = checker.limits(list[0])?.error;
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
  const checker = checkerFor(() => (reads++, list));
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
