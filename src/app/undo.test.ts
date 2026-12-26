import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer } from "../lib/api/fakeServer.testSupport.ts";
import type { ConfigChange, ConfigWrite } from "../lib/api/config.ts";

// Dynamic imports let fakeServer install location before the client initializes its base URL.
const server = fakeServer();
const { connect } = await import("../lib/api/client.ts");
const { absent } = await import("../lib/configPath.ts");
const { onNotice } = await import("../lib/notify.ts");
const { t } = await import("../lib/i18n.ts");
const { changesSecret, undoOffer } = await import("./undo.ts");
connect({ unauthorized() {}, server() {} });

const saved: ConfigWrite = {
  before: 4,
  revision: 5,
  written: true,
  changes: [],
  restart_required: false,
};
const alias: ConfigChange[] = [
  { path: "oauth/model-alias/claude", before: [], next: [{ name: "a", alias: "b" }] },
];
const stale = () =>
  Response.json({ errors: [{ code: "precondition_failed", title: "x" }] }, { status: 412 });

test("undo restores the revision before the save, over the one the save made", async () => {
  server.sent.length = 0;
  server.answer = () => Response.json({});
  let reread = 0;
  const offer = await undoOffer(saved, alias, () => Promise.resolve(reread++));
  assert.equal(offer?.label, t("app.undo.label"));
  // Offered only after the server said it would take the restore.
  assert.deepEqual(
    server.sent.map((s) => `${s.url.pathname}${s.url.search} ${s.headers["If-Match"]}`),
    ['/admin/v0/config/revisions/4/restore?dry_run=true "5"'],
  );
  offer?.run();
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(server.sent[1].url.pathname, "/admin/v0/config/revisions/4/restore");
  assert.equal(server.sent[1].url.search, "");
  assert.equal(server.sent[1].headers["If-Match"], '"5"');
  assert.equal(reread, 1);
});

test("undo after another change does nothing and says so", async () => {
  server.answer = () => Response.json({});
  const offer = await undoOffer(saved, alias, async () => {});
  const seen: string[] = [];
  const stop = onNotice((n) => seen.push(`${n.level}:${n.message}`));
  server.answer = stale;
  server.sent.length = 0;
  offer?.run();
  await new Promise((done) => setTimeout(done, 20));
  stop();
  assert.equal(server.sent.length, 1);
  assert.deepEqual(seen, [`error:${t("app.undo.changed")}`]);
});

test("no undo for a save that changed a secret, one the server refuses, or none", async () => {
  const secret: ConfigChange[][] = [
    [{ path: "server/tls/key", before: "$secret", next: "/etc/key.pem" }],
    [{ path: "requests/proxy-url", before: absent, next: "http://me:pw@proxy.example" }],
    [{ path: "client", before: { a: 1 }, next: { a: 1, headers: { "X-Team": "t" } } }],
    [
      {
        path: "api-keys/claude",
        before: [{ name: "one", keys: [{ "api-key": "$secret" }] }],
        next: [],
      },
    ],
  ];
  server.sent.length = 0;
  for (const changes of secret)
    assert.equal(await undoOffer(saved, changes, async () => {}), undefined);
  assert.equal(await undoOffer({ ...saved, written: false }, alias, async () => {}), undefined);
  assert.equal(server.sent.length, 0);
  server.answer = () =>
    Response.json({ errors: [{ code: "secret_destination_changed" }] }, { status: 422 });
  assert.equal(await undoOffer(saved, alias, async () => {}), undefined);
});

test("a secret that the save left as it was does not stop the undo", () => {
  const group = { name: "one", keys: [{ "api-key": "$secret" }] };
  assert.equal(
    changesSecret([
      {
        path: "api-keys/claude",
        before: [group],
        next: [{ ...group, "excluded-models": ["x"] }],
      },
    ]),
    false,
  );
});
