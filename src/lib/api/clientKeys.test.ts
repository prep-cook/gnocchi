import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeServer } from "./fakeServer.testSupport.ts";

const server = fakeServer();
const { connect } = await import("./client.ts");
// The fake server must install location before the client reads its module-level base URL.
const { ConfigChangedError, patchResource, readResource, replaceResource } =
  await import("./config.ts");
const {
  clientKeyUsage,
  createClientKey,
  deleteClientKey,
  listClientKeys,
  revealClientKey,
  saveClientKey,
} = await import("./clientKeys.ts");
const { listClientModels } = await import("./proxy.ts");
connect({ unauthorized() {}, server() {} });

const written = { revision: 4, written: true, changes: [], restart_required: false };
// An apply names the global revision, read just before it.
const isRevisionRead = (url: URL) => url.pathname.endsWith("/revisions");
const revisions = () => Response.json({ revisions: [{ rev: 4 }], links: [] });
const applies = () => server.sent.filter(({ method }) => method === "POST");
const resource = {
  kind: "client-key",
  id: "client-stable",
  ord: 0,
  rev: 3,
  spec: { key: "$secret" },
  masked_key: "…",
};

test("ordinary client listing does not request a plaintext export", async () => {
  server.sent.length = 0;
  server.answer = () => Response.json({ resources: [resource], links: [] });
  assert.deepEqual(await listClientKeys(), { resources: [resource], links: [] });
  assert.deepEqual(
    server.sent.map(({ url }) => url.pathname),
    ["/admin/v0/config/resources/client-key"],
  );
});

test("client creation and deletion use resource identity and revision", async () => {
  server.sent.length = 0;
  server.answer = ({ url }) => (isRevisionRead(url) ? revisions() : Response.json(written));
  const { id, restartRequired } = await createClientKey({ key: "new-client-key" });
  assert.equal(restartRequired, false);
  const creation = applies()[0].body as {
    ops: { kind: string; id: string; spec: unknown; if_absent: boolean }[];
  };
  assert.equal(creation.ops[0].kind, "client-key");
  assert.ok(id);
  assert.equal(creation.ops[0].id, id);
  assert.equal(creation.ops[0].if_absent, true);
  assert.deepEqual(creation.ops[0].spec, { key: "new-client-key" });
  assert.equal(await deleteClientKey(resource, true), true);
  assert.equal(applies()[1].headers["If-Match"], '"4"');
  assert.deepEqual(applies()[1].body, {
    ops: [{ op: "delete", kind: "client-key", id: resource.id, if_rev: resource.rev }],
  });
});

test("the only key is deleted only for a caller who may open the server", async () => {
  server.sent.length = 0;
  let listed = [resource, { ...resource, id: "other" }];
  server.answer = ({ url }) => {
    if (isRevisionRead(url)) return revisions();
    const isList = url.pathname.endsWith("/resources/client-key");
    return Response.json(isList ? { resources: listed, links: [] } : written);
  };
  assert.equal(await deleteClientKey(resource, false), true);
  // The revision comes first: a key removed after the list is read refuses the write.
  assert.deepEqual(
    server.sent.map(({ url }) => url.pathname.split("/").at(-1)),
    ["revisions", "client-key", "apply"],
  );
  listed = [resource];
  assert.equal(await deleteClientKey(resource, false), false);
  assert.equal(applies().length, 1);
  assert.equal(await deleteClientKey(resource, true), true);
  assert.equal(applies().length, 2);
});

test("explicit reveal reads the one key with its secret, and no other's", async () => {
  server.sent.length = 0;
  server.answer = () => Response.json({ ...resource, spec: { key: "actual-client-key" } });
  assert.equal(await revealClientKey(resource.id), "actual-client-key");
  assert.deepEqual(
    server.sent.map(({ url }) => `${url.pathname}${url.search}`),
    [`/admin/v0/config/resources/client-key/${resource.id}?include_secrets=true`],
  );
  server.answer = () => Response.json({ errors: [{ code: "not_found" }] }, { status: 404 });
  await assert.rejects(revealClientKey(resource.id), ConfigChangedError);
});

test("a key is added over plain HTTP, where crypto.randomUUID does not exist", async () => {
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  try {
    server.answer = ({ url }) =>
      isRevisionRead(url) ? revisions() : Response.json({ ...written, restart_required: true });
    const first = await createClientKey({ key: "sk-http" });
    const second = await createClientKey({ key: "sk-http" });
    assert.match(first.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.notEqual(first.id, second.id);
    assert.equal(first.restartRequired, true);
  } finally {
    Reflect.deleteProperty(crypto, "randomUUID");
  }
});

test("resource writes reject a stale revision without retry", async () => {
  server.sent.length = 0;
  server.answer = () => Response.json(resource);
  assert.deepEqual(await readResource("client-key", resource.id), resource);
  server.answer = ({ url }) =>
    isRevisionRead(url)
      ? revisions()
      : Response.json({ error: "precondition_failed" }, { status: 412 });
  await assert.rejects(deleteClientKey(resource, true), ConfigChangedError);
  await assert.rejects(replaceResource(resource, { key: "rotated-key" }), ConfigChangedError);
  assert.equal(applies().length, 2);
});

test("masked or empty values cannot become a client credential", async () => {
  server.sent.length = 0;
  for (const key of ["", "$secret"]) {
    await assert.rejects(createClientKey({ key }), ConfigChangedError);
    await assert.rejects(listClientModels(key), ConfigChangedError);
  }
  assert.equal(server.sent.length, 0);
  server.answer = () => Response.json(resource);
  await assert.rejects(revealClientKey(resource.id), ConfigChangedError);
});

test("masked provider switches patch by revision without revealing their spec", async () => {
  server.sent.length = 0;
  server.answer = ({ url }) => (isRevisionRead(url) ? revisions() : Response.json(written));
  const provider = { kind: "provider", id: "provider-stable", ord: 0, rev: 7, spec: "$secret" };
  await patchResource(provider, { enabled: false });
  assert.equal(applies().length, 1);
  assert.equal(applies()[0].url.pathname, "/admin/v0/config/apply");
  assert.deepEqual(applies()[0].body, {
    ops: [{ op: "patch", kind: "provider", id: provider.id, patch: { enabled: false }, if_rev: 7 }],
  });
});

test("a key is named and limited when it is made, and saved at its revision", async () => {
  server.sent.length = 0;
  server.answer = ({ url }) => (isRevisionRead(url) ? revisions() : Response.json(written));
  const limited = { key: "sk-new", limit: { tokens: 10, reset: "day" as const } };
  const { id } = await createClientKey(limited, "laptop");
  await createClientKey({ key: "sk-other" });
  await saveClientKey(resource, { ...resource.spec, disabled: true }, "");
  const ops = applies().map(({ body }) => (body as { ops: Record<string, unknown>[] }).ops[0]);
  assert.deepEqual(ops[0], {
    op: "put",
    kind: "client-key",
    id,
    spec: limited,
    description: "laptop",
    if_absent: true,
  });
  assert.equal("description" in (ops[1] ?? {}), false);
  assert.deepEqual(ops[2], {
    op: "put",
    kind: "client-key",
    id: resource.id,
    spec: { key: "$secret", disabled: true },
    description: "",
    if_rev: 3,
  });
});

test("the usage of the client keys is read without a page size", async () => {
  server.sent.length = 0;
  const report = {
    id: "client-stable",
    tokens: { used: 7, limit: 8 },
    cost_usd: null,
    resets_at: null,
    state: "ready",
  };
  server.answer = () => Response.json({ client_keys: [report], links: [] });
  assert.deepEqual(await clientKeyUsage(), [report]);
  assert.deepEqual(
    server.sent.map(({ url }) => `${url.pathname}${url.search}`),
    ["/admin/v0/usage/client-keys"],
  );
});
