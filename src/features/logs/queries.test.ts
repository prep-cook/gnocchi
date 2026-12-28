import assert from "node:assert/strict";
import { test } from "node:test";
import { onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { drains } from "./live.ts";

const sent: { answer: (records: unknown[]) => void }[] = [];
// The API client reads the page's address when it loads. The fetch ends on an abort, as a real one.
Object.assign(globalThis, {
  location: { href: "http://cpa.test/management.html" },
  fetch: (_: string, { signal }: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      signal?.addEventListener("abort", () => reject(new Error("aborted")));
      sent.push({ answer: (records) => resolve(Response.json({ records })) });
    }),
});
const { connect } = await import("../../lib/api/client.ts");
const { logKeys, queueDrain } = await import("./queries.ts");
const { dropOld } = await import("./useLiveRequests.ts");
connect({ unauthorized: () => undefined, server: () => undefined });

const settled = () => new Promise((done) => setTimeout(done, 10));
const on = { isLive: true, isOpenTab: true, isVisible: true };

/**
 * The query as the Logs page holds it, and the batches it handed over. `canRead` is what the check
 * before a read goes out is told.
 */
function openLogs(at = on, canRead = drains(at)) {
  sent.length = 0;
  const drain = queueDrain();
  let stop = drain.follow(canRead);
  const batches: unknown[][] = [];
  const options = (isOpen: boolean) =>
    drain.query(isOpen, {
      onBatch: (batch) => void batches.push(batch),
      onError: () => undefined,
    });
  const client = new QueryClient();
  const observer = new QueryObserver(client, options(drains(at)));
  client.mount();
  const unsubscribe = observer.subscribe(() => undefined);
  return {
    batches,
    move: (next: typeof on) => {
      stop();
      stop = drain.follow(drains(next));
      observer.setOptions(options(drains(next)));
    },
    leave: () => {
      stop();
      unsubscribe();
      client.unmount();
    },
  };
}

test("the queue is read only while the live view is started, open and shown", async () => {
  for (const [at, reads] of [
    [on, 1],
    [{ ...on, isLive: false }, 0],
    [{ ...on, isOpenTab: false }, 0],
    [{ ...on, isVisible: false }, 0],
  ] as const) {
    // The check before sending lets all through, so only the query's own gate is left.
    const logs = openLogs(at, true);
    await settled();
    assert.equal(sent.length, reads, JSON.stringify(at));
    logs.leave();
  }
});

test("the records of a read that was sent are kept after a pause or a change of tab", async () => {
  for (const next of [
    { ...on, isLive: false },
    { ...on, isOpenTab: false },
  ]) {
    const logs = openLogs();
    await settled();
    logs.move(next);
    sent[0].answer(["a", "b"]);
    await settled();
    assert.deepEqual(logs.batches, [["a", "b"]]);
    logs.leave();
  }
});

test("a read that leaving the page overtakes is not cancelled", async () => {
  const logs = openLogs();
  await settled();
  logs.leave();
  sent[0].answer(["a"]);
  await settled();
  assert.deepEqual(logs.batches, [["a"]]);
});

test("opening the page drops the held requests that are over an hour old", () => {
  const client = new QueryClient();
  dropOld(client);
  assert.equal(client.getQueryData(logKeys.live), undefined);
  const fresh = { seq: 2, at: Date.now() - 60_000 };
  client.setQueryData(logKeys.live, [{ seq: 1, at: Date.now() - 3_700_000 }, fresh]);
  dropOld(client);
  assert.deepEqual(client.getQueryData(logKeys.live), [fresh]);
  client.clear();
});

test("a read that waited for the network goes out only if the live view is open", async () => {
  for (const [next, reads] of [
    [on, 1],
    [{ ...on, isOpenTab: false }, 0],
    [{ ...on, isLive: false }, 0],
  ] as const) {
    onlineManager.setOnline(false);
    const logs = openLogs();
    await settled();
    assert.equal(sent.length, 0);
    logs.move(next);
    onlineManager.setOnline(true);
    await settled();
    assert.equal(sent.length, reads, JSON.stringify(next));
    logs.leave();
  }
});
