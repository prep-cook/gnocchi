import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { ConfigApplyResult, ConfigChange, ConfigOperation } from "./config.ts";
import { fakeServer } from "./fakeServer.testSupport.ts";

const server = fakeServer();
// Dynamic imports let fakeServer install location before the client initializes its base URL.
const { ApiError, connect } = await import("./client.ts");
const { absent, storedValue } = await import("../configPath.ts");
const { ConfigChangedError, readConfig, readConfigValue, replaceConfigValue, replaceConfigValues } =
  await import("./config.ts");
connect({ unauthorized() {}, server() {} });

const ok: ConfigApplyResult = {
  revision: 12,
  written: true,
  changes: [],
  restart_required: false,
};
// An apply names the global revision, read just before it.
const applies = () => server.sent.filter(({ method }) => method === "POST");
const answerApply = (apply: () => Response) => {
  server.answer = ({ url }) =>
    url.pathname.endsWith("/revisions")
      ? Response.json({ revisions: [{ rev: 11 }], links: [] })
      : apply();
};

test("effective reads keep stable resource identities and select values locally", async () => {
  const provider = {
    "@id": "provider-one",
    keys: [{ "@id": "key-one", "api-key": "$secret", auth_index: "live-index" }],
  };
  const config = { "api-keys": { claude: [provider] }, routing: { strategy: "fill-first" } };
  server.answer = () => Response.json(config);
  server.sent.length = 0;
  assert.deepEqual(await readConfig(), config);
  assert.deepEqual(await readConfigValue("api-keys/claude"), [provider]);
  assert.deepEqual(
    server.sent.map((s) => `${s.method} ${s.url.pathname}`),
    ["GET /admin/v0/config/effective", "GET /admin/v0/config/effective"],
  );
});

test("only a missing value uses a fallback; null and request errors stay intact", async () => {
  server.answer = () => Response.json({ access: { "api-keys": null } });
  assert.equal(await readConfigValue("access/api-keys", { fallback: [] }), null);
  assert.deepEqual(await readConfigValue("oauth/model-alias/codex", { fallback: [] }), []);
  assert.equal(await readConfigValue("missing", { fallback: absent }), absent);
  await assert.rejects(
    readConfigValue("missing"),
    (e) => e instanceof ApiError && e.status === 404 && e.code === "not_found",
  );
  server.answer = () => Response.json({ errors: [{ code: "read_failed" }] }, { status: 500 });
  await assert.rejects(
    readConfigValue("routing", { fallback: {} }),
    (e) => e instanceof ApiError && e.status === 500,
  );
});

test("multiple changes use one atomic apply with expectations and preserved @id fields", async () => {
  const before = [
    {
      "@id": "provider-one",
      keys: [{ "@id": "key-one", "api-key": "$secret", auth_index: "live-index" }],
    },
  ];
  const next = [{ ...before[0], prefix: "team" }];
  const changes: ConfigChange[] = [
    { path: "api-keys/claude", before, next },
    { path: "routing/strategy", before: "fill-first", next: "round-robin" },
  ];
  answerApply(() => Response.json(ok));
  server.sent.length = 0;
  // With the revision the write was made over, which an undo restores.
  assert.deepEqual(await replaceConfigValues(changes), { ...ok, before: 11 });
  assert.equal(applies().length, 1);
  const sent = applies()[0];
  assert.equal(`${sent.method} ${sent.url.pathname}`, "POST /admin/v0/config/apply");
  const ops: ConfigOperation[] = [
    { op: "set", path: "api-keys/claude", value: next, expect: before },
    { op: "set", path: "routing/strategy", value: "round-robin", expect: "fill-first" },
  ];
  assert.deepEqual(sent.body, { ops });
  assert.equal(sent.headers["Content-Type"], "application/json");
  assert.equal(sent.headers["If-Match"], '"11"');
});

test("the single-value helper delegates to apply after reading only the revision", async () => {
  answerApply(() => Response.json(ok));
  server.sent.length = 0;
  await replaceConfigValue("routing/strategy", "fill-first", "round-robin");
  assert.deepEqual(
    server.sent.map((s) => `${s.method} ${s.url.pathname}${s.url.search}`),
    ["GET /admin/v0/config/revisions?limit=1", "POST /admin/v0/config/apply"],
  );
  assert.deepEqual(applies()[0].body, {
    ops: [{ op: "set", path: "routing/strategy", value: "round-robin", expect: "fill-first" }],
  });
});

test("absent baselines become JSON defaults and absent next values become unset ops", async () => {
  const path = "access/api-keys";
  assert.equal(storedValue({ access: { "api-keys": null } }, path), null);
  assert.equal(storedValue({ access: {} }, path), absent);
  assert.equal(storedValue({ access: null }, path), absent);
  answerApply(() => Response.json(ok));
  await replaceConfigValues([
    { path, before: absent, next: ["key"], unset: absent },
    { path: "oauth/model-alias", before: absent, next: {}, unset: {} },
    { path: "routing/strategy", before: absent, next: "round-robin" },
    { path: "routing/aliases/my alias", before: { enabled: true }, next: absent },
    { path: "upstream/proxy-url", before: null, next: "http://proxy.test" },
    { path: "server/host", before: undefined, next: "127.0.0.1" },
  ]);
  assert.deepEqual(server.sent.at(-1)!.body, {
    ops: [
      { op: "set", path, value: ["key"], expect: null },
      { op: "set", path: "oauth/model-alias", value: {}, expect: {} },
      { op: "set", path: "routing/strategy", value: "round-robin", expect: null },
      { op: "unset", path: "routing/aliases/my alias", expect: { enabled: true } },
      { op: "set", path: "upstream/proxy-url", value: "http://proxy.test", expect: null },
      { op: "set", path: "server/host", value: "127.0.0.1", expect: null },
    ],
  });
});

test("a 412 rejects the whole batch as ConfigChangedError without a retry", async () => {
  answerApply(() =>
    Response.json(
      { errors: [{ code: "precondition_failed", detail: "changed" }] },
      { status: 412 },
    ),
  );
  server.sent.length = 0;
  await assert.rejects(
    replaceConfigValues([
      { path: "routing/strategy", before: "fill-first", next: "round-robin" },
      { path: "requests/retry/count", before: 0, next: 2 },
    ]),
    (e) => e instanceof ConfigChangedError && e.path.includes("routing/strategy"),
  );
  assert.equal(applies().length, 1);
  answerApply(() =>
    Response.json(
      {
        errors: [
          { code: "precondition_failed", detail: "changed", pointer: "/requests/retry/count" },
        ],
      },
      { status: 412 },
    ),
  );
  await assert.rejects(
    replaceConfigValues([
      { path: "routing/strategy", before: "fill-first", next: "round-robin" },
      { path: "requests/retry/count", before: 0, next: 2 },
    ]),
    (e) => e instanceof ConfigChangedError && e.path === "requests/retry/count",
    "of a batch, the path the server names",
  );
  answerApply(() => Response.json({ errors: [{ code: "invalid_config" }] }, { status: 422 }));
  await assert.rejects(
    replaceConfigValue("requests/retry/count", 0, 2),
    (e) => e instanceof ApiError && e.status === 422,
  );
});

test("invalid paths reject reads and entire batches before issuing a request", async () => {
  server.sent.length = 0;
  await assert.rejects(readConfigValue("oauth/../key"), /Invalid configuration path/);
  await assert.rejects(
    replaceConfigValues([
      { path: "routing/strategy", before: "fill-first", next: "round-robin" },
      { path: "oauth//key", before: absent, next: [] },
    ]),
    /Invalid configuration path/,
  );
  assert.equal(server.sent.length, 0);
});

test("a provider exchanged since it was shown refuses the write, before or during it", async () => {
  // The masked list looks the same after an exchange; only the resource's revision moves.
  const groups = [{ "@id": "p1", keys: [{ "@id": "k1", "api-key": "$secret" }] }];
  let rev = 7;
  server.answer = ({ url }) =>
    url.pathname.endsWith("/config/effective")
      ? Response.json({ "api-keys": { claude: groups } }, { headers: { "x-ck-revision": "7" } })
      : url.pathname.endsWith("/revisions")
        ? Response.json({ revisions: [{ rev: 11 }], links: [] })
        : url.pathname.endsWith("/apply")
          ? Response.json(ok)
          : Response.json({ kind: "provider", id: "p1", ord: 0, rev, spec: {} });
  const shown = (await readConfig())["@revision"];
  const path = "api-keys/claude";
  const change = { path, before: groups, next: [], providers: [{ id: "p1", shown }] };
  await replaceConfigValues([change]);
  assert.deepEqual(server.sent.at(-1)!.body, {
    ops: [
      { op: "check", kind: "provider", id: "p1", revisions: [7] },
      { op: "set", path, value: [], expect: groups },
    ],
  });
  rev = 8;
  server.sent.length = 0;
  await assert.rejects(replaceConfigValues([change]), ConfigChangedError);
  assert.deepEqual(
    server.sent.map(({ method }) => method),
    ["GET"],
  );
});
