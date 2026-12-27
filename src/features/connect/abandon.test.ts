import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer } from "../../lib/api/fakeServer.testSupport.ts";

// Dynamic imports let fakeServer install location before the client initializes its base URL.
const server = fakeServer();
const { connect, disconnect } = await import("../../lib/api/client.ts");
const { onNotice } = await import("../../lib/notify.ts");
const { abandon } = await import("./abandon.ts");

test("a cancellation the ended session cut off says nothing; a refused one says so", async () => {
  const seen: string[] = [];
  const stop = onNotice((n) => seen.push(n.level));
  // As the wizard leaves it when a 401 or another tab's sign-out unmounts it.
  disconnect();
  await abandon("s1", "claude");
  assert.deepEqual(seen, []);
  connect({ unauthorized() {}, server() {} });
  server.answer = () => Response.json({ errors: [{ detail: "failed" }] }, { status: 500 });
  await abandon("s1", "claude");
  assert.deepEqual(seen, ["error"]);
  stop();
  disconnect();
});
