import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeServer } from "../../lib/api/fakeServer.testSupport.ts";

// Dynamic imports let fakeServer install location before the client initializes its base URL.
fakeServer();
const { ApiError, ConnectionError } = await import("../../lib/api/client.ts");
const { routes } = await import("../../lib/api/routes.ts");
const { t } = await import("../../lib/i18n.ts");
const { failureWhy, partialText, sendAtOnce, sendEach } = await import("./batch.ts");

test("a batch's lost connection reads as its sentence, not as the reason code", () => {
  for (const reason of ["unreachable", "timeout"] as const) {
    const why = failureWhy(new ConnectionError(reason));
    assert.ok(why !== null);
    const text = partialText("Refreshed 0.", [{ name: "a.json", why }]);
    assert.ok(text.includes(t(`app.connection.${reason}`)), text);
    assert.ok(!text.includes(reason), text);
  }
});

test("a batch goes on past a failure and names it", async () => {
  const page = { reload: () => Promise.resolve(true), isMounted: () => true };
  const send = (u: string) =>
    u === "one" ? Promise.reject(new Error("source busy")) : Promise.resolve();
  assert.deepEqual(await sendEach(page, ["one", "two"], send), [{ u: "one", why: "source busy" }]);
});

test("a stale batch is sent once, fails, and picks the hashes again from the reread list", async () => {
  const calls: string[] = [];
  const page = {
    reload: () => Promise.resolve(!!calls.push("reload")),
    repick: () => void calls.push("repick"),
  };
  const fail = (status: number) => () => {
    calls.push("send");
    return Promise.reject(new ApiError("refused", status, "", routes.batchCredentials));
  };
  await assert.rejects(sendAtOnce(page, fail(412)), /refused/);
  assert.deepEqual(calls.splice(0), ["send", "reload", "repick"]);
  await assert.rejects(sendAtOnce(page, fail(500)), /refused/);
  assert.deepEqual(calls.splice(0), ["send"]);
  await sendAtOnce(page, () => Promise.resolve(calls.push("send")));
  assert.deepEqual(calls, ["send", "reload", "repick"]);
});
