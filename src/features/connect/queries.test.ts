import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeServer } from "../../lib/api/fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("../../lib/api/client.ts");
const { readStatus } = await import("./queries.ts");
connect({ unauthorized() {}, server() {} });

test("a sign-in the server no longer knows is no success, whatever accounts are new", async () => {
  server.answer = ({ url }) =>
    url.pathname.includes("/sign-ins/")
      ? Response.json({ errors: [{ code: "not_found", detail: "gone" }] }, { status: 404 })
      : Response.json({ credentials: [{ name: "other-tab.json", provider: "copilot" }] });
  assert.deepEqual(await readStatus("expired"), { status: "unknown" });
});

test("a sign-in the server knows is what it says", async () => {
  for (const [status, answer] of [
    ["pending", "wait"],
    ["completed", "ok"],
  ]) {
    server.answer = () => Response.json({ id: "a", provider: "copilot", status });
    assert.deepEqual(await readStatus("a"), { status: answer });
  }
});
