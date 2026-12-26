import assert from "node:assert/strict";
import { test } from "node:test";
import type { Config } from "../../lib/api/config.ts";
import { fakeServer } from "../../lib/api/fakeServer.testSupport.ts";
import type { Notice } from "../../lib/notify.ts";
import type { Entry, Family } from "../../lib/providerGroups.ts";

// Dynamic imports let fakeServer install location before the client initializes its base URL.
const server = fakeServer();
const { ApiError, connect, sessionMark, disconnect } = await import("../../lib/api/client.ts");
const { ConfigChangedError } = await import("../../lib/api/config.ts");
const { routes } = await import("../../lib/api/routes.ts");
const { t } = await import("../../lib/i18n.ts");
const { onNotice } = await import("../../lib/notify.ts");
const { createAction } = await import("../../app/useAction.ts");
const { countText, PartlyDone, sendParts } = await import("./batch.ts");
const { keyChanges, keyPart, keysToSwitch, namedKeys, resetEach, shownAfter, writeKeys } =
  await import("./keys.ts");

const entry = (family: Family, id: string, disabled?: boolean) =>
  ({ family, group: { "@id": id, disabled }, name: id }) as Entry;
const picked = (groups: Entry[], revision = 7) => ({
  groups,
  shown: new Map(groups.map((e) => [`${e.family}:${e.group["@id"]}`, revision])),
});
const session = () => true;
const sent = () => Promise.resolve();
const refused = (error: Error) => () => Promise.reject(error);
const part = (names: string[], done: string, send: () => Promise<unknown> = sent) => ({
  names,
  done,
  send,
});

test("switching reaches only the key groups that are not in that state yet", () => {
  const groups = [entry("claude", "on"), entry("claude", "off", true)];
  assert.deepEqual(keysToSwitch(groups, true), [groups[0]]);
  assert.deepEqual(keysToSwitch(groups, false), [groups[1]]);
});

test("the count names each kind that is selected", () => {
  assert.equal(countText(3, 0), "3 accounts");
  assert.equal(countText(1, 0), "1 account");
  assert.equal(countText(0, 2), "2 key groups");
  assert.equal(countText(0, 1), "1 key group");
  assert.equal(countText(3, 2), "3 accounts and 2 key groups");
});

test("one change per family switches its picked groups and leaves the others", () => {
  const claude = [{ "@id": "a" }, { "@id": "b", disabled: true }];
  const codex = [{ "@id": "c" }];
  const config = { "@revision": 7, "api-keys": { claude, codex } } as unknown as Config;
  const both = picked([entry("claude", "a"), entry("codex", "c")], 6);
  const changes = keyChanges(config, both, (g) => [{ ...g, disabled: true }]);
  assert.deepEqual(
    changes.map(({ path, next, providers }) => ({ path, next, providers })),
    [
      {
        path: "api-keys/claude",
        next: [{ "@id": "a", disabled: true }, claude[1]],
        providers: [{ id: "a", shown: 6 }],
      },
      {
        path: "api-keys/codex",
        next: [{ "@id": "c", disabled: true }],
        providers: [{ id: "c", shown: 6 }],
      },
    ],
  );
  assert.equal(changes[0].before, claude);
});

test("a delete takes every picked group of a family in the one change", () => {
  const claude = [{ "@id": "a" }, { "@id": "b" }, { "@id": "c" }];
  const config = { "api-keys": { claude } } as unknown as Config;
  const changes = keyChanges(
    config,
    picked([entry("claude", "a"), entry("claude", "c")]),
    () => [],
  );
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].next, [claude[1]]);
  assert.deepEqual(
    changes[0].providers?.map((p) => p.id),
    ["a", "c"],
  );
});

test("a delete names five key groups and counts the rest", () => {
  const groups = ["a", "b", "c", "d", "e", "f", "g"].map((id) => entry("claude", id));
  assert.deepEqual(namedKeys(groups), [
    "a",
    "b",
    "c",
    "d",
    "e",
    t("accounts.confirm.moreKeys", { count: 2 }),
  ]);
  assert.deepEqual(namedKeys(groups.slice(0, 2)), ["a", "b"]);
});

test("a batch of both kinds says what each part finished", async () => {
  const done = await sendParts(session, [
    part(["ada"], "1 account disabled"),
    part(["team"], "1 API key disabled"),
  ]);
  assert.equal(done, "1 account disabled, 1 API key disabled");
});

test("a part that fails is named with its reason beside what finished", async () => {
  const stale = new ConfigChangedError("api-keys/claude");
  const run = sendParts(session, [
    part(["ada"], "1 account disabled"),
    part(["team", "spare"], "2 API keys disabled", refused(stale)),
  ]);
  await assert.rejects(run, (error: Error) => {
    assert.ok(error.message.startsWith("1 account disabled"), error.message);
    for (const name of ["team", "spare", t("app.action.configChanged")])
      assert.ok(error.message.includes(name), error.message);
    // The page still learns that the refusal was a changed server copy.
    assert.equal(error.cause, stale);
    return true;
  });
});

test("the key part is sent after the account part failed, and both failures are named", async () => {
  const busy = new ApiError("source busy", 500, "", routes.batchCredentials);
  let isSent = false;
  const run = sendParts(session, [
    part(["ada"], "1 account disabled", refused(busy)),
    part(["team"], "1 API key disabled", () => {
      isSent = true;
      return Promise.reject(new ConfigChangedError("api-keys/claude"));
    }),
  ]);
  await assert.rejects(run, (error: Error) => {
    for (const words of ["ada", "team", t("app.action.configChanged")])
      assert.ok(error.message.includes(words), error.message);
    return true;
  });
  assert.ok(isSent);
});

test("a batch of one kind fails with its own error", async () => {
  const stale = new ConfigChangedError("api-keys/claude");
  await assert.rejects(
    sendParts(session, [part(["team"], "1 API key disabled", refused(stale))]),
    (error) => error === stale,
  );
});

/** A server whose Claude groups were last written at `revs`; returns the applied operations. */
function claudeServer(revs: Record<string, number>) {
  server.sent.length = 0;
  const applied: { ops: Record<string, unknown>[] }[] = [];
  const claude = Object.keys(revs).map((id) => ({ "@id": id }));
  server.answer = ({ url, body }) => {
    const id = url.pathname.split("/").pop()!;
    if (url.pathname.includes("/resources/")) return Response.json({ id, rev: revs[id] });
    if (url.pathname.endsWith("/revisions")) return Response.json({ revisions: [{ rev: 9 }] });
    if (url.pathname.endsWith("/restore")) return Response.json({ revision: 11 });
    if (url.pathname.endsWith("/apply")) {
      applied.push(body as (typeof applied)[number]);
      return Response.json({ revision: 10, written: true, changes: [], restart_required: false });
    }
    return Response.json({ "api-keys": { claude } }, { headers: { "x-ck-revision": "9" } });
  };
  connect({ unauthorized() {}, server() {} });
  return applied;
}

test("a group written since it was selected is left alone, and the others are written", async () => {
  const applied = claudeServer({ replaced: 9, kept: 4 });
  const both = picked([entry("claude", "replaced"), entry("claude", "kept")], 7);
  const { written, changed } = await writeKeys(both, () => []);
  disconnect();
  assert.deepEqual(
    [written.map((e) => e.name), changed.map((e) => e.name)],
    [["kept"], ["replaced"]],
  );
  assert.equal(applied.length, 1);
  const set = applied[0].ops.find((op) => op.op === "set")!;
  assert.deepEqual(set.value, [{ "@id": "replaced" }]);
});

test("each picked group is read once, and its check names that revision", async () => {
  const applied = claudeServer({ first: 4, second: 5 });
  await writeKeys(picked([entry("claude", "first"), entry("claude", "second")]), () => []);
  disconnect();
  assert.equal(server.sent.filter((s) => s.url.pathname.includes("/resources/")).length, 2);
  const checks = applied[0].ops.filter((op) => op.op === "check");
  assert.deepEqual(
    checks.map((op) => op.revisions),
    [[4], [5]],
  );
});

/** A page whose selection is `selection`. */
function keyPage(selection: ReturnType<typeof picked>) {
  const page = {
    shown: selection.shown as ReturnType<typeof shownAfter>,
    rereadConfig: () => Promise.resolve(),
    wroteKeys: (ids: string[], revision?: number) => {
      page.shown = shownAfter(page.shown, ids, revision);
    },
  };
  return page;
}

test("after the page's own write a selected group means that write, not a later one", async () => {
  // This page's write was revision 8, another tab's 9.
  const applied = claudeServer({ team: 9 });
  const selection = picked([entry("claude", "team")], 7);
  const shown = shownAfter(selection.shown, ["claude:team", "claude:unselected"], 8);
  assert.deepEqual([...shown], [["claude:team", 8]]);
  const { changed, receipt } = await writeKeys({ ...selection, shown }, () => []);
  disconnect();
  assert.equal(changed.length, 1);
  assert.equal(receipt, undefined);
  assert.deepEqual(applied, []);
});

test("a batch whose key groups all changed names them", async () => {
  const applied = claudeServer({ team: 9, spare: 9 });
  const selection = picked([entry("claude", "team"), entry("claude", "spare")], 7);
  const page = keyPage(selection);
  const keys = keyPart(
    page,
    selection,
    () => [],
    (count) => `${count} API keys deleted`,
  );
  await assert.rejects(sendParts(session, [keys]), (error: Error) => {
    for (const words of ["team", "spare", t("app.action.configChanged")])
      assert.ok(error.message.includes(words), error.message);
    assert.ok(!error.message.includes("deleted"), error.message);
    assert.ok(error.cause instanceof ConfigChangedError);
    return true;
  });
  disconnect();
  assert.deepEqual(applied, []);
  // Picked anew from what the reread shows.
  assert.equal(page.shown.size, 0);
});

test("a part that refused some of its own says what was done and what was not", async () => {
  const stale = new ConfigChangedError("api-keys/claude");
  const less = new PartlyDone("1 API key deleted", [{ name: "spare", why: "changed" }], stale);
  await assert.rejects(
    sendParts(session, [part(["team", "spare"], "2 API keys deleted", refused(less))]),
    (error: Error) => {
      assert.ok(error.message.startsWith("1 API key deleted"), error.message);
      assert.ok(error.message.includes("spare") && !error.message.includes("team"), error.message);
      assert.equal(error.cause, stale);
      return true;
    },
  );
});

test("the key part offers its undo past a failed account part, and owns the restore", async () => {
  claudeServer({ team: 4 });
  const selection = picked([entry("claude", "team")]);
  const page = keyPage(selection);
  const keys = keyPart(
    page,
    selection,
    (g) => [{ ...g, disabled: true }],
    () => "1 API key disabled",
  );
  const changed = new ApiError("changed", 412, "precondition_failed", routes.batchCredentials);
  const notices: Notice[] = [];
  const stop = onNotice((n) => notices.push(n));
  const run = createAction(() => {}, "accounts");
  await run(() =>
    sendParts(session, [part(["ada"], "1 account disabled", refused(changed)), keys]),
  );
  assert.equal(notices.length, 1);
  for (const words of ["ada", "changed", "1 API key disabled"])
    assert.ok(notices[0].message.includes(words), notices[0].message);
  assert.equal(notices[0].action?.label, t("accounts.batch.undoKeys"));
  assert.equal(page.shown.get("claude:team"), 10);
  notices[0].action?.run();
  await new Promise((done) => setTimeout(done, 20));
  stop();
  disconnect();
  assert.equal(page.shown.get("claude:team"), 11);
});

test("both parts are sent in the session they were confirmed in, and in no other", async () => {
  let count = 0;
  const counted = () => Promise.resolve(count++);
  connect({ unauthorized() {}, server() {} });
  const isSameSession = sessionMark();
  await sendParts(isSameSession, [part(["ada"], "", counted), part(["team"], "", counted)]);
  assert.equal(count, 2);
  // Signed out and in again between the two.
  const relogin = () => {
    disconnect();
    connect({ unauthorized() {}, server() {} });
    return counted();
  };
  await assert.rejects(
    sendParts(isSameSession, [part(["ada"], "", relogin), part(["team"], "", counted)]),
    /session-changed/,
  );
  disconnect();
  assert.equal(count, 3);
  const over = new ApiError("key refused", 401, "", routes.batchCredentials);
  await assert.rejects(
    sendParts(session, [part(["ada"], "", refused(over)), part(["team"], "", counted)]),
    (error) => error === over,
  );
  assert.equal(count, 3);
});

const wait = (authIndex: string) => ({ provider: "claude", authIndex, until: 1, models: [] });

test("a reset tries every key and counts those cleared and those not", async () => {
  const tried: string[] = [];
  const reset = ({ authIndex }: { authIndex: string }) => {
    tried.push(authIndex);
    return authIndex === "a"
      ? Promise.reject(new ApiError("source busy", 500, "", routes.resetKeyCooldown))
      : Promise.resolve();
  };
  await assert.rejects(resetEach(session, [wait("a"), wait("b"), wait("c")], reset), {
    message: t("accounts.batch.cooldownsPartial", { cleared: 2, failed: 1, why: "source busy" }),
  });
  assert.deepEqual(tried, ["a", "b", "c"]);
});
