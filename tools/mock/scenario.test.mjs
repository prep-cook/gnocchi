import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { startMock } from "./start.mjs";

// A module that makes the server's clock run a minute for every millisecond.
const CLOCK =
  "const real = Date.now, start = real(); Date.now = () => start + (real() - start) * 60000;";
const FAST = `data:text/javascript,${encodeURIComponent(CLOCK)}`;

test("the cases scenario serves every state, does not change, and key usage fails", async () => {
  const { child, base } = await startMock(["--scenario", "cases"], ["--import", FAST]);
  const read = (path) =>
    fetch(`${base}/admin/v0/${path}`, { headers: { Authorization: "Bearer mock" } });
  try {
    const { credentials } = await (await read("credentials")).json();
    assert.equal(credentials.length, 40);
    assert.equal(new Set(credentials.map((a) => a.id)).size, 40);
    assert.ok(credentials.every((a) => /^[0-9a-f]{64}$/.test(a.document_hash)));
    const count = (is) => credentials.filter(is).length;
    const waits = (a, scope) => a.cooldowns.some((c) => c.scope === scope);
    assert.deepEqual(
      {
        disabled: count((a) => a.disabled),
        waiting: count((a) => waits(a, "credential")),
        modelWaiting: count((a) => waits(a, "model")),
        broken: count((a) => a.status === "error" && !waits(a, "credential")),
      },
      { disabled: 3, waiting: 6, modelWaiting: 1, broken: 4 },
    );
    // Past several ten-minute borders, where generated accounts start a new bucket.
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual((await (await read("credentials")).json()).credentials, credentials);
    assert.equal((await read("usage/upstream-keys")).status, 502);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});
