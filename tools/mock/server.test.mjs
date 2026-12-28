import assert from "node:assert/strict";
import { once } from "node:events";
import { get } from "node:http";
import { test } from "node:test";
import { startMock } from "./start.mjs";

async function assertIdentities(read, apply, original) {
  const expectedProviders = structuredClone(original["api-keys"].claude);
  expectedProviders[0].keys[0].auth_index = "a stale live index";
  expectedProviders[0].keys[0]["auth-index"] = "also ignored";
  const providers = structuredClone(expectedProviders);
  providers[0].name = "renamed";
  providers.push({ "@id": "second-provider", name: "second", keys: [{ "api-key": "second-key" }] });
  await apply([
    { op: "set", path: "api-keys/claude", value: providers, expect: expectedProviders },
  ]);
  const current = (await read())["api-keys"].claude;
  assert.equal(current[0]["@id"], original["api-keys"].claude[0]["@id"]);
  assert.match(
    current[0].keys[0]["@id"],
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.equal(current[0].keys[0]["@id"], original["api-keys"].claude[0].keys[0]["@id"]);
  assert.equal(current[0].keys[0]["api-key"], "$secret");
  assert.equal(current[0].keys[0].auth_index, original["api-keys"].claude[0].keys[0].auth_index);
  assert.equal(Object.hasOwn(current[0].keys[0], "auth-index"), false);
  await apply([
    { op: "set", path: "api-keys/claude", value: [...current].reverse(), expect: current },
  ]);
  assert.deepEqual((await read())["api-keys"].claude, [...current].reverse());
  await apply([{ op: "set", path: "model-routers", value: [{ name: "first", models: [] }] }]);
  const routers = (await read())["model-routers"];
  await apply([
    {
      op: "set",
      path: "model-routers",
      value: [{ ...routers[0], name: "renamed" }],
      expect: routers,
    },
  ]);
  assert.equal((await read())["model-routers"][0]["@id"], routers[0]["@id"]);
}

async function assertHiddenSecrets(read, apply, headers, base) {
  await apply([
    { op: "set", path: "management/secret-key", value: "not-a-real-key", expect: "$secret" },
  ]);
  // As the server, from now on only the new key is taken.
  assert.equal((await fetch(`${base}/admin/v0/config/effective`, { headers })).status, 401);
  headers.Authorization = "Bearer not-a-real-key";
  const management = (await read()).management;
  assert.equal(management["secret-key"], "$secret");
  assert.equal(
    (await apply([{ op: "set", path: "management", value: management, expect: management }]))
      .written,
    false,
  );
  await apply([
    {
      op: "set",
      path: "oauth/providers/codex/live-media-relay/ice-servers",
      value: [
        {
          urls: ["turn:example.invalid"],
          username: "private-user",
          credential: "private-password",
        },
      ],
    },
  ]);
  const oauth = (await read()).oauth;
  const server = oauth.providers.codex["live-media-relay"]["ice-servers"][0];
  assert.equal(server.username, "$secret");
  assert.equal(server.credential, "$secret");
  assert.equal(
    (await apply([{ op: "set", path: "oauth", value: oauth, expect: oauth }])).written,
    false,
  );
}

async function assertResourceRevisions(apply, get) {
  const client = (await get("/admin/v0/config/resources/client-key")).resources[0];
  await apply([
    {
      op: "patch",
      kind: "client-key",
      id: client.id,
      patch: { key: "rotated-secret" },
      if_rev: client.rev,
    },
  ]);
  const changed = await get(`/admin/v0/config/resources/client-key/${client.id}`);
  assert.ok(changed.rev > client.rev);
  assert.equal(changed.created_rev, client.created_rev);
  assert.equal(changed.spec.key, "$secret");
  await apply(
    [
      {
        op: "patch",
        kind: "client-key",
        id: client.id,
        patch: { key: "stale" },
        if_rev: client.rev,
      },
    ],
    412,
  );
  await apply(
    [{ op: "put", kind: "client-key", id: client.id, spec: { key: "stale" }, if_rev: client.rev }],
    412,
  );
  const exported = async () =>
    (await get("/admin/v0/config/export?include_secrets=true")).resources.find(
      ({ kind, id }) => kind === "client-key" && id === client.id,
    );
  assert.equal((await exported()).spec.key, "rotated-secret");
  await apply([
    {
      op: "put",
      kind: "client-key",
      id: client.id,
      spec: { key: "replaced-secret" },
      if_rev: changed.rev,
    },
  ]);
  assert.deepEqual((await exported()).spec, { key: "replaced-secret" });
}

async function assertClientResources(read, apply, get) {
  const clients = (await get("/admin/v0/config/resources/client-key")).resources;
  assert.equal(clients.length, 6);
  assert.ok(clients.every((resource) => resource.spec.key === "$secret" && resource.rev > 0));
  assert.deepEqual(
    (await read()).access["api-keys"],
    clients.map(({ id, spec }) => ({ "@id": id, ...spec })),
  );
  assert.deepEqual(await get(`/admin/v0/config/resources/client-key/${clients[0].id}`), clients[0]);
  await get("/admin/v0/config/resources/client-key/missing", 404);
  const publicExport = await get("/admin/v0/config/export");
  const explicitPublic = await get("/admin/v0/config/export?include_secrets=false");
  assert.deepEqual(publicExport, explicitPublic);
  assert.equal(publicExport.format, "cooker-config");
  const clientExport = publicExport.resources.find(
    ({ kind, id }) => kind === "client-key" && id === clients[0].id,
  );
  assert.equal(clientExport.spec.key, "$secret");
  const plaintext = await get("/admin/v0/config/export?include_secrets=true");
  const originalKey = plaintext.resources.find(
    ({ kind, id }) => kind === "client-key" && id === clients[0].id,
  ).spec.key;
  assert.notEqual(originalKey, "$secret");
  const one = `/admin/v0/config/resources/client-key/${clients[0].id}`;
  assert.equal((await get(`${one}?include_secrets=true`)).spec.key, originalKey);
  await get(`${one}?include_secrets=1`, 400);
  assert.equal(
    publicExport.resources.find(({ kind }) => kind === "provider").spec.keys[0]["api-key"],
    "$secret",
  );
  await get("/admin/v0/config/export?include_secrets=1", 400);
  assert.equal(
    (await get("/v1/models", 200, { Authorization: `Bearer ${originalKey}` })).object,
    "list",
  );
  await get("/v1/models", 401, { Authorization: "Bearer $secret" });

  const reversed = [...(await read()).access["api-keys"]].reverse();
  await apply([{ op: "set", path: "access/api-keys", value: reversed }]);
  const reordered = (await get("/admin/v0/config/resources/client-key")).resources;
  assert.deepEqual(
    reordered.map(({ id }) => id),
    [...clients].reverse().map(({ id }) => id),
  );
  const revealed = await get("/admin/v0/config/export?include_secrets=true");
  assert.equal(
    revealed.resources.find(({ kind, id }) => kind === "client-key" && id === clients[0].id).spec
      .key,
    originalKey,
  );
  return clients;
}

async function assertClientResourceMutations(read, apply, get, clients) {
  const create = {
    op: "put",
    kind: "client-key",
    id: "new-client",
    spec: { key: "new-client-secret" },
    if_absent: true,
  };
  await apply([create], 200, "?dry_run=true");
  await get("/admin/v0/config/resources/client-key/new-client", 404);
  await apply([create]);
  await apply([create], 412);
  const added = await get("/admin/v0/config/resources/client-key/new-client");
  assert.equal(added.spec.key, "$secret");
  assert.deepEqual((await read()).access["api-keys"].at(-1), { "@id": added.id, key: "$secret" });
  await apply([{ op: "delete", kind: "client-key", id: added.id, if_rev: added.rev - 1 }], 412);
  await apply(
    [
      { op: "delete", kind: "client-key", id: added.id, if_rev: added.rev },
      { op: "delete", kind: "client-key", id: clients[0].id, if_rev: 0 },
    ],
    412,
  );
  assert.deepEqual(await get(`/admin/v0/config/resources/client-key/${added.id}`), added);
  // A description is the operator's name for the key: a put without one keeps it.
  const put = { op: "put", kind: "client-key", id: added.id, spec: { key: "$secret" } };
  await apply([{ ...put, description: "laptop", if_rev: added.rev }]);
  const named = await get(`/admin/v0/config/resources/client-key/${added.id}`);
  assert.equal(named.description, "laptop");
  assert.equal(named.masked_key, "…cret");
  assert.ok(named.rev > added.rev);
  await apply([{ ...put, if_rev: named.rev }]);
  const kept = await get(`/admin/v0/config/resources/client-key/${added.id}`);
  assert.equal(kept.description, "laptop");
  assert.deepEqual((await read()).access["api-keys"].at(-1), { "@id": added.id, key: "$secret" });
  await apply([{ op: "delete", kind: "client-key", id: added.id, if_rev: kept.rev }]);
  await get(`/admin/v0/config/resources/client-key/${added.id}`, 404);
}

async function assertProviderResources(read, apply, get) {
  const group = (await read())["api-keys"].claude[0];
  await apply([
    {
      op: "set",
      path: "api-keys/claude",
      value: [
        {
          ...group,
          keys: [...group.keys, { "api-key": "second-child-secret" }],
          headers: { "X-Custom": "private-header" },
          "base-url": "https://user:pass@example.invalid/v1?token=private",
        },
      ],
    },
  ]);
  const maskedGroup = (await read())["api-keys"].claude[0];
  assert.equal(maskedGroup.headers["X-Custom"], "$secret");
  assert.equal(maskedGroup["base-url"], "$secret");
  assert.ok(maskedGroup.keys.every((key) => key["api-key"] === "$secret"));
  const children = [...maskedGroup.keys].reverse();
  await apply([
    {
      op: "set",
      path: "api-keys/claude",
      value: [{ ...maskedGroup, keys: children }],
      expect: [maskedGroup],
    },
  ]);
  assert.deepEqual((await read())["api-keys"].claude[0].keys, children);
  const ambiguous = children.map((key) => ({ "api-key": key["api-key"] }));
  await apply(
    [{ op: "set", path: "api-keys/claude", value: [{ ...maskedGroup, keys: ambiguous }] }],
    400,
  );
  assert.deepEqual((await read())["api-keys"].claude[0].keys, children);
  const storedGroup = (await get("/admin/v0/config/export?include_secrets=true")).resources.find(
    ({ kind, id }) => kind === "provider" && id === group["@id"],
  ).spec;
  assert.equal(storedGroup.keys[0]["api-key"], "second-child-secret");
  assert.equal(storedGroup.headers["X-Custom"], "private-header");
  assert.equal(storedGroup["base-url"], "https://user:pass@example.invalid/v1?token=private");
  const usage = await get("/admin/v0/usage/upstream-keys");
  assert.deepEqual(
    usage.upstream_keys
      .filter((key) => key.provider === "claude")
      .map((key) => key.auth_index)
      .sort(),
    children.map(({ auth_index }) => auth_index).sort(),
  );
  const providerResource = await get(`/admin/v0/config/resources/provider/${group["@id"]}`);
  assert.equal(providerResource.spec.keys[0]["api-key"], "$secret");
  assert.equal(providerResource.spec.headers["X-Custom"], "$secret");
}

async function assertResources(read, apply, get) {
  const clients = await assertClientResources(read, apply, get);
  await assertClientResourceMutations(read, apply, get, clients);
  await assertResourceRevisions(apply, get);
  await assertProviderResources(read, apply, get);
}

async function assertAtomicApply(read, apply) {
  const original = await read();
  const failed = await apply(
    [
      {
        op: "set",
        path: "routing/strategy",
        value: "fill-first",
        expect: original.routing.strategy,
      },
      { op: "unset", path: "routing/session-affinity", expect: false },
    ],
    412,
  );
  assert.equal(failed.errors[0].code, "precondition_failed");
  assert.deepEqual(await read(), original);
  const changed = await apply([
    { op: "set", path: "routing/strategy", value: "fill-first", expect: original.routing.strategy },
    { op: "set", path: "routing/strategy", value: "round-robin", expect: "fill-first" },
    { op: "unset", path: "routing/session-affinity", expect: true },
  ]);
  assert.equal(changed.revision, 2);
  assert.equal((await read()).routing.strategy, "round-robin");
  assert.equal(Object.hasOwn((await read()).routing, "session-affinity"), false);
  for (const expect of [null, [], {}]) {
    await apply([{ op: "unset", path: "routing/session-affinity", expect }]);
  }
  assert.equal((await apply([])).revision, 2);
  return original;
}

async function assertDryRun(read, apply, send, revision) {
  const current = await read();
  const change = [{ op: "set", path: "routing/strategy", value: "fill-first" }];
  const asked = await apply(change, 200, "?dry_run=true");
  assert.deepEqual([asked.dry_run, asked.written], [true, false]);
  assert.equal((await send(change, { dry_run: true }, await revision())).status, 400);
  assert.deepEqual(await read(), current);
}

test(
  "admin mock applies atomic preconditions and keeps resource identities",
  { timeout: 15_000 },
  async () => {
    const { child, base } = await startMock();
    const headers = { Authorization: "Bearer mock", "Content-Type": "application/json" };
    const read = async () => {
      const response = await fetch(`${base}/admin/v0/config/effective`, { headers });
      assert.equal(response.status, 200);
      return response.json();
    };
    const send = (ops, extra, ifMatch, query = "") =>
      fetch(`${base}/admin/v0/config/apply${query}`, {
        method: "POST",
        headers: ifMatch === undefined ? headers : { ...headers, "If-Match": ifMatch },
        body: JSON.stringify({ ops, ...extra }),
      });
    const revision = async () => {
      const response = await fetch(`${base}/admin/v0/config/revisions?limit=1`, { headers });
      return `"${(await response.json()).revisions[0].rev}"`;
    };
    const apply = async (ops, expected = 200, query = "") => {
      const response = await send(ops, {}, await revision(), query);
      assert.equal(response.status, expected, await response.clone().text());
      const body = await response.json();
      if (expected === 200)
        assert.equal(response.headers.get("x-ck-revision"), String(body.revision));
      return body;
    };
    const get = async (path, expected = 200, extraHeaders = {}) => {
      const response = await fetch(`${base}${path}`, { headers: { ...headers, ...extraHeaders } });
      assert.equal(response.status, expected, await response.clone().text());
      return response.json();
    };
    try {
      const unchanged = await read();
      const ops = [{ op: "set", path: "routing/strategy", value: "fill-first" }];
      assert.equal((await send(ops, {})).status, 428);
      assert.equal((await send(ops, {}, `"999999"`)).status, 412);
      assert.deepEqual(await read(), unchanged);

      const original = await assertAtomicApply(read, apply);

      await assertIdentities(read, apply, original);
      await assertHiddenSecrets(read, apply, headers, base);
      await assertResources(read, apply, get);

      await assertDryRun(read, apply, send, revision);
      const current = await read();
      await apply([{ op: "unset", path: "" }], 400);
      assert.deepEqual(await read(), current);
      await apply(
        [
          { op: "set", path: "routing/strategy", value: "fill-first" },
          { op: "set", path: "no-such-section/setting", value: true },
        ],
        422,
      );
      assert.deepEqual(await read(), current);

      assert.equal((await fetch(`${base}/admin/v0/credential-sources`, { headers })).status, 404);
      assert.equal((await fetch(`${base}/admin/v0/credentials`, { headers })).status, 200);
    } finally {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  },
);

test("mock configuration and CORS match management responses", { timeout: 15_000 }, async (t) => {
  const { child, base } = await startMock();
  try {
    await t.test("an import does not send a masked key to another address", async () => {
      const headers = { Authorization: "Bearer mock", "Content-Type": "application/json" };
      const exported = await (await fetch(`${base}/admin/v0/config/export`, { headers })).json();
      const moved = exported.resources.find((r) => r.kind === "provider" && r.spec["base-url"]);
      const imported = () =>
        fetch(`${base}/admin/v0/config/import?dry_run=true`, {
          method: "POST",
          headers: { ...headers, "If-Match": `"${exported.revision}"` },
          body: JSON.stringify(exported),
        });
      assert.equal((await imported()).status, 200);
      moved.spec["base-url"] = "https://elsewhere.example.invalid/v1";
      const refused = await imported();
      assert.equal(refused.status, 422);
      assert.equal((await refused.json()).errors[0].code, "secret_destination_changed");
    });
    await t.test("preflight and regular responses expose management headers", async () => {
      const exposed = [
        "X-Ck-Trace-Id",
        "X-Ck-Version",
        "X-Ck-Commit",
        "X-Ck-Build-Date",
        "X-SERVER-VERSION",
        "X-SERVER-BUILD-DATE",
        "Location",
        "Retry-After",
        "ETag",
        "X-Request-Id",
        "OpenAI-Request-Id",
      ];
      for (const [path, extra] of [
        ["/admin/v0/config/effective", ["X-Ck-Revision", "X-Ck-Published-Revision"]],
      ]) {
        for (const method of ["OPTIONS", "GET"]) {
          const response = await new Promise((resolve, reject) => {
            get(
              `${base}${path}`,
              {
                method,
                headers: {
                  Authorization: "Bearer mock",
                  Origin: "http://dashboard.example.invalid",
                },
              },
              resolve,
            ).on("error", reject);
          });
          response.resume();
          assert.equal(response.statusCode, method === "OPTIONS" ? 204 : 200);
          assert.equal(response.headers["access-control-allow-origin"], "*");
          assert.deepEqual(
            response.headersDistinct["access-control-expose-headers"],
            method === "OPTIONS" ? [exposed.join(", ")] : [exposed.join(", "), extra.join(", ")],
          );
        }
      }
    });
  } finally {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
});

test("/admin/v0 names its version and refuses another one", async () => {
  const { child, base } = await startMock();
  const release = (version) =>
    fetch(`${base}/admin/v0/server/latest-version`, {
      headers: { Authorization: "Bearer mock", ...(version && { "Ck-API-Version": version }) },
    });
  try {
    const served = await release();
    assert.equal(served.status, 200);
    const version = served.headers.get("ck-api-version");
    assert.match(version, /^0\.\d+$/);
    assert.equal((await release(version)).status, 200);
    const refused = await release("0.0");
    assert.equal(refused.status, 406);
    assert.equal(refused.headers.get("ck-api-version"), version);
    assert.equal((await refused.json()).errors[0].code, "api.version_mismatch");
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("as the server, a fresh mock is open, waits for a restart and locks on a hash", async () => {
  const { child, base } = await startMock(["--accounts", "0", "--keyless"]);
  const headers = { Authorization: "Bearer mock", "Content-Type": "application/json" };
  const apply = async (rev, op) => {
    const response = await fetch(`${base}/admin/v0/config/apply`, {
      method: "POST",
      headers: { ...headers, "If-Match": `"${rev}"` },
      body: JSON.stringify({ ops: [op] }),
    });
    return (await response.json()).restart_required;
  };
  const put = (id, rev) => apply(rev, { op: "put", kind: "client-key", id, spec: { key: id } });
  try {
    assert.equal((await fetch(`${base}/v1/models`)).status, 200);
    assert.equal(await put("sk-first", 1), true);
    assert.equal((await fetch(`${base}/v1/models`)).status, 401);
    // Until the restart, every write says so.
    assert.equal(await put("sk-second", 2), true);
    await apply(3, { op: "set", path: "management/secret-key", value: "$2b$typed" });
    const locked = { Authorization: "Bearer $2b$typed" };
    const read = await fetch(`${base}/admin/v0/config/effective`, { headers: locked });
    assert.equal(read.status, 401);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("the mock lists error logs in pages", async () => {
  const { child, base } = await startMock();
  const read = async (path) =>
    (
      await fetch(`${base}/admin/v0/logs/${path}`, { headers: { Authorization: "Bearer mock" } })
    ).json();
  try {
    const first = await read("errors?limit=1");
    assert.equal(first.files.length, 1);
    const last = await read(first.links[0].href);
    assert.equal(last.files.length, 1);
    assert.notEqual(last.files[0].name, first.files[0].name);
    assert.deepEqual(last.links, []);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("credential writes need the hash of the document they change", async () => {
  const { child, base } = await startMock();
  const send = (method, path, headers, body) =>
    fetch(`${base}/admin/v0/credentials${path}`, {
      method,
      headers: { Authorization: "Bearer mock", ...headers },
      body,
    });
  const upload = (headers, files = { "a b.json": '{"type":"claude"}' }) => {
    const form = new FormData();
    for (const [name, text] of Object.entries(files)) form.append("file", new Blob([text]), name);
    return send("POST", "", headers, form);
  };
  const list = async () => (await (await send("GET", "")).json()).credentials;
  try {
    assert.equal((await upload()).status, 428);
    assert.deepEqual(await list(), []);
    const added = await upload({ "If-None-Match": "*" });
    assert.deepEqual(await added.json(), { saved: ["a b.json"], failed: [] });
    assert.equal((await upload({ "If-None-Match": "*" })).status, 412);
    const [{ document_hash: first, ...shown }] = await list();
    for (const old of ["type", "modtime", "created_at"]) assert.ok(!(old in shown), old);
    assert.equal(shown.provider, "claude");
    const starts = shown.recent_requests.map((b) => Date.parse(b.start));
    assert.equal(starts.length, 20);
    assert.ok(starts.every((at, i) => at % 600_000 === 0 && at === starts[0] + i * 600_000));
    const note = JSON.stringify({ note: "changed" });
    assert.equal((await send("PATCH", "/a%20b.json", {}, note)).status, 428);
    const edited = await send("PATCH", "/a%20b.json", { "If-Match": `"${first}"` }, note);
    const { document_hash: hash } = await edited.json();
    assert.notEqual(hash, first);
    assert.equal((await send("DELETE", "/a%20b.json", { "If-Match": `"${first}"` })).status, 412);
    assert.equal((await list())[0].note, "changed");
    const batch = async (...items) =>
      (await send("POST", "/batch", {}, JSON.stringify({ updates: items }))).status;
    const item = { id: "a b.json", document_hash: hash, disabled: true };
    assert.equal(await batch(item, { ...item, id: "gone.json" }), 404);
    assert.equal(await batch({ ...item, document_hash: first }), 412);
    assert.equal((await list())[0].disabled, false);
    assert.equal(await batch(item), 200);
    const [{ document_hash: last, disabled }] = await list();
    assert.equal(disabled, true);
    assert.equal((await send("DELETE", "/a%20b.json", { "If-Match": `"${last}"` })).status, 204);
    assert.deepEqual(await list(), []);
    const isNew = { "If-None-Match": "*" };
    const mixed = await upload(isNew, { "c.json": '{"type":"kimi"}', "d.json": "[]" });
    assert.equal(mixed.status, 207);
    const { saved, failed } = await mixed.json();
    assert.deepEqual(saved, ["c.json"]);
    assert.equal(failed.length, 1);
    assert.deepEqual([failed[0].name, failed[0].code], ["d.json", "invalid_credential"]);
    const none = await upload(isNew, { "e.txt": "{}", "d.json": "[]" });
    assert.equal(none.status, 400);
    const [error] = (await none.json()).errors;
    assert.deepEqual([error.code, error.detail], ["invalid_credential", "file must be .json"]);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});
