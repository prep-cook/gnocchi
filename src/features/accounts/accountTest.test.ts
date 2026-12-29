import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer } from "../../lib/api/fakeServer.testSupport.ts";
import type { CredentialTest } from "../../lib/api/credentials.ts";

fakeServer();
const { ApiError, ConnectionError } = await import("../../lib/api/client.ts");
const { routes } = await import("../../lib/api/routes.ts");
const { refusalOf, resultOf } = await import("./accountTest.ts");

const link = "https://accounts.google.com/signin/continue";
const failed = (
  code: NonNullable<CredentialTest["error"]>["code"],
  status: number | null,
  more: Partial<CredentialTest> = {},
): CredentialTest => ({
  ok: false,
  model: "m",
  status,
  latency_ms: 200,
  error: { code, message: "said" },
  verification_url: null,
  ...more,
});

test("a test that works names the model and the time", () => {
  const works = { ...failed("timeout", 200), ok: true, latency_ms: 1240, error: null };
  const { state, line, reply } = resultOf(works);
  assert.deepEqual([state, reply], ["ready", undefined]);
  assert.match(line, /^Works: m answered in 1\.2\s?s/);
});

test("a refusal shows the status with the provider's words, and what it asks for", () => {
  const refused = resultOf(failed("upstream_error", 429));
  assert.deepEqual(refused, {
    state: "attention",
    line: "m: the provider answered HTTP 429",
    reply: "said",
    note: undefined,
  });
  const asked = resultOf(failed("upstream_error", 403, { verification_url: link }));
  assert.match(asked.note ?? "", /verify this account/);
});

test("words of the server are not shown as the provider's", () => {
  const { line, reply, note } = resultOf(failed("request_failed", null));
  assert.deepEqual([line, reply, note], ["m: the request failed", undefined, "said"]);
  const late = resultOf(failed("timeout", null));
  assert.deepEqual(late, { state: "attention", line: "m: no answer within 60 seconds" });
});

test("a test that was not sent says why", () => {
  const refusal = (status: number, code: string, model = "", pointer?: string) =>
    refusalOf(new ApiError("detail", status, code, routes.testCredential, { pointer }), model).line;
  assert.match(refusal(409, "credential_unavailable"), /^This account cannot be tested/);
  assert.match(refusal(409, "credential_busy"), /already running/);
  assert.match(refusal(400, "invalid_value", "m", "/model"), /with m\. Choose another model/);
  assert.match(refusal(400, "invalid_value", "", "/model"), /no model that can be tested/);
  assert.equal(refusal(400, "something_new"), "detail");
  assert.match(refusalOf(new ConnectionError("timeout"), "").line, /did not answer/);
});
