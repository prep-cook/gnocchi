import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./api/client.ts");
const { isUnclear, ProviderRefusal } = await import("./providerRequest.ts");
const { listResets, spendReset, unfinishedReset } = await import("./usageResets.ts");
connect({ unauthorized() {}, server() {} });

const account = {
  auth_index: "a",
  provider: "codex",
  id_token: { chatgpt_account_id: "acct" },
} as Credential;
const claude = { auth_index: "c", provider: "claude" } as Credential;
type Probe = { method: string; url: string; header: Record<string, string>; data?: string };
const answers = (status_code: number, body: unknown) => {
  server.answer = () => Response.json({ status_code, header: {}, body: JSON.stringify(body) });
};
const last = () => server.sent.at(-1)!.body as Probe;
const sentIds = () => JSON.parse(last().data!) as Record<string, string>;
const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;

test("a Codex reset is used by its id, under a request id of its own", async () => {
  answers(200, { code: "reset" });
  assert.equal(await spendReset(account, "one"), "done");
  const { method, url, header } = last();
  assert.equal(
    `${method} ${url}`,
    "POST https://chatgpt.com/backend-api/wham/rate-limit-reset-credits/consume",
  );
  assert.equal(header["Chatgpt-Account-Id"], "acct");
  const first = sentIds();
  assert.equal(first.credit_id, "one");
  assert.match(first.redeem_request_id, UUID);
  await spendReset(account, "two");
  assert.notEqual(sentIds().redeem_request_id, first.redeem_request_id);
});

test("another try after an unclear outcome sends the same request id, until the answer is clear", async () => {
  answers(408, {});
  await assert.rejects(spendReset(account, "lost"), isUnclear);
  assert.equal(unfinishedReset(account)?.id, "lost");
  const { redeem_request_id } = sentIds();
  answers(504, {});
  await assert.rejects(spendReset(account, "lost"), isUnclear);
  assert.equal(sentIds().redeem_request_id, redeem_request_id);
  server.answer = () => Promise.reject(new TypeError("connection lost"));
  await assert.rejects(spendReset(account, "lost"), isUnclear);
  assert.equal(sentIds().redeem_request_id, redeem_request_id);
  assert.equal(unfinishedReset({ ...account, auth_index: "b" }), undefined);
  // Another account in the same file.
  const other = { ...account, id_token: { chatgpt_account_id: "other" } };
  assert.equal(unfinishedReset(other), undefined);
  // A refusal says nothing about the first try.
  answers(429, {});
  await assert.rejects(spendReset(account, "lost"), ProviderRefusal);
  assert.equal(sentIds().redeem_request_id, redeem_request_id);
  answers(200, { code: "an outcome of later" });
  await assert.rejects(spendReset(account, "lost"), isUnclear);
  assert.equal(sentIds().redeem_request_id, redeem_request_id);
  answers(200, { code: "already_redeemed" });
  assert.equal(unfinishedReset(account)?.id, "lost");
  assert.equal(await spendReset(account, "lost"), "done");
  assert.equal(unfinishedReset(account), undefined);
  assert.equal(sentIds().redeem_request_id, redeem_request_id);
  await spendReset(account, "lost");
  assert.notEqual(sentIds().redeem_request_id, redeem_request_id);
});

test("a refusal used nothing: it is clear, and names its status", async () => {
  for (const status of [401, 403, 404, 429]) {
    answers(status, {});
    for (const a of [account, claude]) {
      await assert.rejects(spendReset(a, "refused", "org"), (error) => {
        assert.ok(error instanceof ProviderRefusal);
        assert.equal(error.status, status);
        return !isUnclear(error);
      });
      assert.equal(unfinishedReset(a), undefined);
    }
  }
  answers(200, { code: "nothing_to_reset" });
  assert.equal(await spendReset(account, "refused"), "nothing");
  answers(200, { code: "no_credit" });
  assert.equal(await spendReset(account, "refused"), "gone");
});

test("a Claude reset names its grant and organization, with the headers of a usage check", async () => {
  answers(200, { result: "reset" });
  assert.equal(await spendReset(claude, "grant", "org-1"), "done");
  const { method, url, header } = last();
  assert.equal(
    `${method} ${url}`,
    "POST https://api.anthropic.com/api/organizations/org-1/reset_rate_limits",
  );
  assert.deepEqual(header, {
    Authorization: "Bearer $TOKEN$",
    "Content-Type": "application/json",
    "anthropic-beta": "oauth-2025-04-20",
    "User-Agent": "claude-cli/2.1.280 (external, cli)",
  });
  const { request_id, ...rest } = sentIds();
  assert.deepEqual(rest, { program: "cedar_ember", grant_id: "grant" });
  assert.match(request_id, UUID);
  for (const [result, outcome] of [
    ["not_limited", "nothing"],
    ["cooldown", "tooSoon"],
    ["ineligible", "refused"],
    ["unavailable", "refused"],
    ["already_used", "gone"],
  ]) {
    answers(200, { result });
    assert.equal(await spendReset(claude, "grant", "org-1"), outcome);
  }
});

test("a Claude reset that was used already is this one only after its answer was lost", async () => {
  answers(200, {});
  await assert.rejects(spendReset(claude, "lost", "org"), isUnclear);
  const { request_id } = sentIds();
  // Another account in the same file.
  assert.equal(unfinishedReset({ ...claude, email: "other@studio.example" }), undefined);
  // The same grant of another account is another request.
  await assert.rejects(spendReset({ ...claude, auth_index: "d" }, "lost", "org"), isUnclear);
  assert.notEqual(sentIds().request_id, request_id);
  answers(200, { result: "already_used" });
  // A check since may have been refused the profile, which names the organization.
  assert.equal(await spendReset(claude, "lost"), "done");
  assert.match(last().url, /\/organizations\/org\//);
  assert.equal(sentIds().request_id, request_id);
  assert.equal(await spendReset(claude, "lost", "org"), "gone");
});

test("a list of Claude's resets that the answer does not hold is a failed read, not an empty one", async () => {
  answers(200, { cedar_ember: null });
  await assert.rejects(listResets(claude), SyntaxError);
  assert.equal(last().url, "https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1");
});
