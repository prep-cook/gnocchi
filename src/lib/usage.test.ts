import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cleanEvent, SHOWN_BYTES } from "./usage.ts";

test("usage events keep display fields only", () => {
  const raw = {
    timestamp: "2026-10-02T11:59:59Z",
    latency_ms: 100,
    ttft_ms: 40,
    failed: true,
    fail: { status_code: 529, body: "upstream said secret things" },
    api_key: "key-1",
    client_ip: "203.0.113.9",
    user_agent: "tool/1.0",
    model: "claude-sonnet-4-5",
    public_route: "daily",
    tokens: { input_tokens: 10, output_tokens: 5 },
  };
  const e = cleanEvent(raw);
  assert.deepEqual(Object.keys(e).sort(), [
    "at",
    "auth",
    "clientKey",
    "error",
    "failed",
    "id",
    "input",
    "latency",
    "model",
    "output",
    "provider",
    "status",
    "ttft",
  ]);
  const { error, ...rest } = e;
  assert.deepEqual(error, { text: "upstream said secret things", isCut: false });
  for (const hidden of ["203.0.113.9", "tool/1.0", "secret"])
    assert.equal(JSON.stringify(rest).includes(hidden), false);
  assert.deepEqual([e.model, e.status, e.at], ["daily", 529, Date.parse(raw.timestamp)]);
  assert.equal(e.clientKey, "key-1");
});

test("a failure's text is cut at 200 kB and only a failed request has one", () => {
  const long = `${"x".repeat(SHOWN_BYTES - 1)}帳 and on`;
  const { error } = cleanEvent({ failed: true, fail: { status_code: 500, body: long } });
  assert.deepEqual(error, { text: "x".repeat(SHOWN_BYTES - 1), isCut: true });
  assert.equal(cleanEvent({ failed: false, fail: { body: "left over" } }).error, undefined);
});
