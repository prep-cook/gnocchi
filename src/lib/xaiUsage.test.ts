import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./api/client.ts");
const { hasUsage } = await import("./providerUsage.ts");
const { readXaiUsage, xaiWindows } = await import("./xaiUsage.ts");
connect({ unauthorized() {}, server() {} });

const account = { auth_index: "x", provider: "xai" } as Credential;
const end = "2026-07-16T03:25:00Z";
const monthEnd = "2026-08-01T00:00:00Z";
const currentPeriod = { type: "USAGE_PERIOD_TYPE_WEEKLY", start: "2026-07-09T03:25:00Z", end };
const monthly = { ...currentPeriod, type: "usage_period_type_monthly" };
const credits = { config: { currentPeriod, creditUsagePercent: 2 } };
const billing = {
  config: { monthlyLimit: { val: 15000 }, used: { val: 78 }, billingPeriodEnd: monthEnd },
};
const money = {
  spent: { amount: 0.78, currency: "USD" },
  limit: { amount: 150, currency: "USD" },
};
const week = { label: { name: "weeklyLimit" }, used: 2, reset: end };
const month = { label: { name: "monthlyLimit" }, used: 0.5, reset: monthEnd, extra: money };

test("both limits, the credits' first, each with its own reset", () => {
  assert.deepEqual(xaiWindows(credits, billing), [week, month]);
  assert.equal(hasUsage(account), true);
});

test("a missing percent is no number, and its reset is never the billing period's", () => {
  const read = (config: object) => xaiWindows({ config }, {});
  assert.deepEqual(read({ currentPeriod }), [{ ...week, used: null }]);
  const bare = { creditUsagePercent: 7, billingPeriodEnd: monthEnd };
  assert.deepEqual(read(bare), [{ ...week, used: 7, reset: "" }]);
  assert.deepEqual(read({ billingPeriodEnd: monthEnd }), []);
});

test("a monthly period never stands beside the money's row of the same name", () => {
  const period = { config: { currentPeriod: monthly, creditUsagePercent: 2 } };
  const named = { ...week, label: { name: "monthlyLimit" } };
  assert.deepEqual(xaiWindows(period, {}), [named]);
  assert.deepEqual(xaiWindows(period, billing), [month]);
  // Without the amount used the second row has no money, and the number stays.
  const noAmount = { config: { monthlyLimit: 15000 } };
  assert.deepEqual(xaiWindows(period, noAmount), [named]);
});

test("a monthly limit needs a number above 0; amounts can come bare", () => {
  for (const config of [{}, { monthlyLimit: { val: 0 } }, { monthlyLimit: 0 }, { used: 5 }])
    assert.deepEqual(xaiWindows({}, { config }), []);
  const bare = { monthlyLimit: 15000, used: 78, billingPeriodEnd: monthEnd };
  assert.deepEqual(xaiWindows({}, { config: bare }), [month]);
  const unused = { monthlyLimit: 15000, billingPeriodEnd: monthEnd };
  assert.deepEqual(xaiWindows({}, { config: unused }), [
    { label: { name: "monthlyLimit" }, used: null, reset: monthEnd },
  ]);
});

/** Answers by the end of the address asked for; any other is refused with 404. */
function provider(answers: Record<string, [number, unknown]>) {
  const paths: string[] = [];
  server.answer = (s) => {
    const { url } = s.body as { url: string };
    paths.push(url.slice(url.indexOf("/v1/") + 4));
    const found = Object.entries(answers).find(([end]) => url.endsWith(`/v1/${end}`));
    const [status_code, body] = found?.[1] ?? [404, {}];
    return Response.json({ status_code, header: {}, body: JSON.stringify(body) });
  };
  return paths;
}

const answers: Record<string, [number, unknown]> = {
  "billing?format=credits": [200, credits],
  billing: [200, billing],
  settings: [200, { subscription_tier_display: "SuperGrok Heavy" }],
  "user?include=subscription": [200, { subscriptionTier: "SuperGrok" }],
};

test("a check asks one after another and names the plan of the first answer", async () => {
  const paths = provider(answers);
  const read = await readXaiUsage(account);
  assert.deepEqual(paths, ["billing?format=credits", "billing", "settings"]);
  assert.deepEqual(read.windows, [week, month]);
  assert.equal(read.usage.plan, "Heavy");
  assert.deepEqual(server.sent.at(-1)?.body, {
    auth_index: "x",
    method: "GET",
    url: "https://cli-chat-proxy.grok.com/v1/settings",
    header: {
      Authorization: "Bearer $TOKEN$",
      Accept: "application/json",
      "x-xai-token-auth": "xai-grok-cli",
      "x-grok-client-version": "1.0.122",
      "User-Agent": "xai-grok-workspace/1.0.122",
    },
  });
});

test("one billing answer is enough", async () => {
  provider({ ...answers, billing: [500, {}] });
  assert.deepEqual((await readXaiUsage(account)).windows, [week]);
  provider({ ...answers, "billing?format=credits": [500, {}] });
  assert.deepEqual((await readXaiUsage(account)).windows, [month]);
  // This server could not reach xAI for the second.
  provider(answers);
  const { answer } = server;
  server.answer = (s) =>
    (s.body as { url: string }).url.endsWith("/billing")
      ? Response.json({ errors: [{ code: "request_failed" }] }, { status: 502 })
      : answer(s);
  assert.deepEqual((await readXaiUsage(account)).windows, [week]);
});

test("both billing requests refused fail the check with the first one's status", async () => {
  const paths = provider({ "billing?format=credits": [401, {}], billing: [500, {}] });
  await assert.rejects(readXaiUsage(account), { status: 401 });
  assert.equal(paths.length, 2);
});

test("a request that gets no answer ends the check there", async () => {
  const paths = provider(answers);
  const { answer } = server;
  server.answer = (s) => {
    void answer(s);
    throw new TypeError("network");
  };
  await assert.rejects(readXaiUsage(account));
  assert.deepEqual(paths, ["billing?format=credits"]);
});

test("the plan is the second answer's where the first names none; no plan fails nothing", async () => {
  for (const settings of [
    [500, {}],
    [200, {}],
  ] as [number, unknown][]) {
    provider({ ...answers, settings });
    assert.equal((await readXaiUsage(account)).usage.plan, "SuperGrok");
  }
  provider({ "billing?format=credits": [200, credits], billing: [200, billing] });
  const read = await readXaiUsage(account);
  assert.equal(read.usage.plan, undefined);
  assert.deepEqual(read.windows, [week, month]);
});
