import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./api/client.ts");
const { allowCredits, isUnclear, ProviderRefusal, spendReset, unfinishedReset } =
  await import("./codexCredits.ts");
connect({ unauthorized() {}, server() {} });

const account = { auth_index: "a", id_token: { chatgpt_account_id: "acct" } } as Credential;
type Probe = { method: string; url: string; header: Record<string, string>; data?: string };
const answers = (status_code: number, body: unknown) => {
  server.answer = () => Response.json({ status_code, header: {}, body: JSON.stringify(body) });
};
const last = () => server.sent.at(-1)!.body as Probe;
const sentIds = () => JSON.parse(last().data!) as { redeem_request_id: string; credit_id: string };

test("a reset is used by its id, under a request id of its own", async () => {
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
  assert.match(
    first.redeem_request_id,
    /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
  );
  await spendReset(account, "two");
  assert.notEqual(sentIds().redeem_request_id, first.redeem_request_id);
});

test("another try after an unclear outcome sends the same request id, until the answer is clear", async () => {
  answers(504, {});
  await assert.rejects(spendReset(account, "lost"), isUnclear);
  const { redeem_request_id } = sentIds();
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
    await assert.rejects(spendReset(account, "refused"), (error) => {
      assert.ok(error instanceof ProviderRefusal);
      assert.equal(error.status, status);
      return !isUnclear(error);
    });
    assert.equal(unfinishedReset(account), undefined);
  }
  answers(200, { code: "nothing_to_reset" });
  assert.equal(await spendReset(account, "refused"), "nothing");
  answers(200, { code: "no_credit" });
  assert.equal(await spendReset(account, "refused"), "noCredit");
});

test("the credit setting is what the provider confirms, not what was asked", async () => {
  answers(200, { can_consume_personal_credits_chatpass: false });
  assert.equal(await allowCredits(account, true), false);
  const { method, url, data } = last();
  assert.equal(
    `${method} ${url}`,
    "PATCH https://chatgpt.com/backend-api/settings/account_user_setting?feature=can_consume_personal_credits_chatpass&value=true",
  );
  assert.equal(data, undefined);
  answers(200, {});
  await assert.rejects(allowCredits(account, true), SyntaxError);
});
