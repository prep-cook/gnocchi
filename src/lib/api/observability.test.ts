import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeServer } from "./fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./client.ts");
// The fake server must install location before the client reads its module-level base URL.
const { apiKeyUsage } = await import("./observability.ts");
connect({ unauthorized() {}, server() {} });

test("a provider named like an Object member keeps its own counts", async () => {
  const counts = { success: 1, failed: 0, recent_requests: [] };
  server.answer = () =>
    Response.json({
      upstream_keys: [{ provider: "constructor", auth_index: "a1", ...counts }],
      links: [],
    });
  assert.deepEqual(Object.entries(await apiKeyUsage()), [["constructor", { a1: counts }]]);
});
