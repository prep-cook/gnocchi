import { strict as assert } from "node:assert";
import { mock, test } from "node:test";
import { fakeServer } from "./api/fakeServer.testSupport.ts";
import { dashboardToken, dropToken, forget, keepToken, onForgotten } from "./keyStore.ts";

const server = fakeServer("http://cpa.test/router/management.html#/accounts");
const TOKEN = "cooker-dashboard-token:/router/";
const CHANNEL = "cooker.session:/router/";
const storageAccess = mock.fn(() => undefined);
for (const name of ["sessionStorage", "indexedDB"])
  Object.defineProperty(globalThis, name, { configurable: true, get: storageAccess });

test("the token is kept in localStorage alone, under the name of the page's path", () => {
  keepToken("secret");
  assert.deepEqual([...server.stored], [[TOKEN, "secret"]]);
  assert.equal(dashboardToken(), "secret");
  dropToken();
  assert.equal(dashboardToken(), null);
  assert.equal(server.stored.size, 0);
  assert.equal(storageAccess.mock.callCount(), 0);
});

test("forget drops the token and tells the other tabs once", async () => {
  // Another tab: a second listener on the channel, as a page in another tab would hold.
  const heard: string[] = [];
  const watcher = new BroadcastChannel(CHANNEL);
  watcher.onmessage = (event: MessageEvent) => heard.push(String(event.data));
  const signedOut = new Promise<void>((resolve) => {
    const stop = onForgotten(() => {
      stop();
      resolve();
    });
  });
  keepToken("secret");
  forget();
  assert.equal(dashboardToken(), null);
  await signedOut;
  // Let any echo arrive before counting.
  await new Promise((resolve) => setTimeout(resolve, 20));
  watcher.close();
  assert.deepEqual(heard, ["signed-out"]);
  assert.equal(storageAccess.mock.callCount(), 0);
});

test("a sign-out of the dashboard under another path is not heard", async () => {
  let calls = 0;
  const stop = onForgotten(() => calls++);
  const { href } = location;
  Object.assign(globalThis, { location: { href: "http://cpa.test/other/management.html" } });
  forget();
  Object.assign(globalThis, { location: { href } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  stop();
  assert.equal(calls, 0);
});

test("other messages on the channel are not a sign-out", async () => {
  let calls = 0;
  const stop = onForgotten(() => calls++);
  const other = new BroadcastChannel(CHANNEL);
  other.postMessage("something-else");
  await new Promise((resolve) => setTimeout(resolve, 20));
  other.close();
  stop();
  assert.equal(calls, 0);
});

test("without BroadcastChannel, forget and onForgotten skip the broadcast", () => {
  const saved = globalThis.BroadcastChannel;
  Object.defineProperty(globalThis, "BroadcastChannel", {
    value: undefined,
    configurable: true,
    writable: true,
  });
  try {
    assert.doesNotThrow(() => forget());
    const stop = onForgotten(() => {});
    assert.doesNotThrow(stop);
  } finally {
    Object.defineProperty(globalThis, "BroadcastChannel", {
      value: saved,
      configurable: true,
      writable: true,
    });
  }
});

test("a browser that blocks storage has no token, and nothing throws", () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new DOMException("blocked", "SecurityError");
    },
  });
  assert.doesNotThrow(() => keepToken("secret"));
  assert.doesNotThrow(() => forget());
  assert.equal(dashboardToken(), null);
});
