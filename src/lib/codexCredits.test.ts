import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Credential } from "./api/credentials.ts";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./api/client.ts");
const { allowCredits, readSubscriptionEnd } = await import("./codexCredits.ts");
connect({ unauthorized() {}, server() {} });

const account = { auth_index: "a", id_token: { chatgpt_account_id: "acct" } } as Credential;
type Probe = { method: string; url: string; data?: string };
const answers = (status_code: number, body: unknown) => {
  server.answer = () => Response.json({ status_code, header: {}, body: JSON.stringify(body) });
};
const last = () => server.sent.at(-1)!.body as Probe;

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

test("the subscription is asked for by the account's id, and not without one", async () => {
  answers(200, { active_until: "2027-01-20T00:00:00Z" });
  assert.equal(await readSubscriptionEnd(account), Date.parse("2027-01-20T00:00:00Z"));
  assert.equal(last().url, "https://chatgpt.com/backend-api/subscriptions?account_id=acct");
  const sent = server.sent.length;
  assert.equal(await readSubscriptionEnd({ ...account, id_token: undefined }), undefined);
  assert.equal(server.sent.length, sent);
});
