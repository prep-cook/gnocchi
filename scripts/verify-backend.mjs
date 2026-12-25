import assert from "node:assert/strict";

// Intentionally restricted to a disposable local backend. Never point this at production.
const base = "http://127.0.0.1:8317";
const key = "orb-dashboard-test-only";
let checks = 0;
let lastEtag;
async function call(path, method = "GET", body, expected = 200, extraHeaders = {}) {
  const headers = { Authorization: `Bearer ${key}`, ...extraHeaders };
  if (body !== undefined && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const content = await response.text();
  lastEtag = response.headers.get("etag");
  assert.ok(
    [expected].flat().includes(response.status),
    `${method} ${path}: ${content.slice(0, 200)}`,
  );
  console.log(`${response.status} ${method} ${path.split("?")[0]}`);
  checks++;
  return content ? JSON.parse(content) : {};
}

const readConfig = async (path = "") => path.split("/").filter(Boolean).reduce((value, key) => value?.[key], await call("/admin/v0/config/effective"));
// An apply names the global revision it replaces.
const apply = async (ops, expected = 200) => {
  const { revisions } = await call("/admin/v0/config/revisions?limit=1");
  return call("/admin/v0/config/apply", "POST", { ops }, expected, { "If-Match": `"${revisions[0]?.rev ?? 0}"` });
};
const setConfig = async (path, value, expected = 200) => apply([{ op: "set", path, value, expect: (await readConfig(path)) ?? null }], expected);
const config = await readConfig();
// The credential store sits beside the database, which the disposable backend keeps here.
assert.ok(
  String((await call("/admin/v0/credential-sources")).auth_dir).startsWith("/tmp/cooker-backend/"),
  "Not the disposable backend. Refusing mutations.",
);
const backup = await call("/admin/v0/config/export?include_secrets=true");
let uploaded = false;
try {
  await call("/admin/v0/credentials");
  await call("/admin/v0/usage/upstream-keys");
  await call("/admin/v0/usage/queue/drain?count=50", "POST");
  // 503 where the server runs with CK_NO_UPDATE_CHECK=1: a check run need not reach GitHub.
  await call("/admin/v0/server/latest-version", "GET", undefined, [200, 503]);
  const upstream = await call("/admin/v0/probes", "POST", {
    method: "GET",
    url: base + "/healthz",
  });
  assert.equal(upstream.status_code, 200);
  assert.equal(JSON.parse(upstream.body).status, "ok");

  await setConfig("routing/retry/request-retry", 0);
  assert.equal(await readConfig("routing/retry/request-retry"), 0);
  await setConfig("routing/strategy", "fill-first");
  assert.equal(await readConfig("routing/strategy"), "fill-first");
  await setConfig("routing/session-affinity", true);
  assert.equal((await readConfig()).routing["session-affinity"], true);
  await apply([{ op: "unset", path: "routing/session-affinity", expect: true }]);
  await setConfig("routing/retry/request-retry", { value: 4 }, 422);
  assert.equal(
    await readConfig("routing/retry/request-retry"),
    0,
    "Rejected write changed state.",
  );

  await setConfig("access/api-keys", []);
  const clientId = "dashboard-disposable-client";
  const createClient = { op: "put", kind: "client-key", id: clientId, spec: { key: "orb-client-test-only" }, if_absent: true };
  await apply([createClient]);
  await apply([createClient], 412);
  const clients = (await call("/admin/v0/config/resources/client-key")).resources;
  const client = clients.find(({ id }) => id === clientId);
  assert.ok(client?.rev);
  assert.equal(client.spec.key, "$secret");
  assert.deepEqual(await readConfig("access/api-keys"), [{ "@id": clientId, key: "$secret" }]);
  assert.deepEqual(await call(`/admin/v0/config/resources/client-key/${clientId}`), client);
  const maskedExport = await call("/admin/v0/config/export");
  assert.equal(maskedExport.resources.find(({ kind, id }) => kind === "client-key" && id === clientId).spec.key, "$secret");
  const revealedExport = await call("/admin/v0/config/export?include_secrets=true");
  assert.equal(revealedExport.resources.find(({ kind, id }) => kind === "client-key" && id === clientId).spec.key, "orb-client-test-only");
  await apply([{ op: "delete", kind: "client-key", id: clientId, if_rev: client.rev - 1 }], 412);
  await apply([{ op: "delete", kind: "client-key", id: clientId, if_rev: client.rev }]);
  await call(`/admin/v0/config/resources/client-key/${clientId}`, "GET", undefined, 404);
  for (const family of [
    "claude",
    "codex",
    "gemini",
    "vertex",
    "openai-compatibility",
    "interactions",
    "xai",
    "meta",
  ]) {
    const group = {
      name: "disposable",
      "base-url": base,
      "excluded-models": ["*"],
      keys: [{ "api-key": "not-a-provider-credential" }],
    };
    if (family === "openai-compatibility") {
      delete group["excluded-models"];
      group.disabled = true;
      group.models = [{ name: "test-model", alias: "test-model" }];
    }
    await setConfig(`api-keys/${family}`, [group]);
    assert.equal(
      (await readConfig(`api-keys/${family}`))[0].name,
      "disposable",
    );
    await setConfig(`api-keys/${family}`, []);
  }
  await setConfig("oauth/model-alias/claude", [
    { name: "claude-sonnet-4-5", alias: "daily-driver", fork: true },
  ]);
  assert.equal(
    (await readConfig("oauth/model-alias/claude"))[0].alias,
    "daily-driver",
  );
  await setConfig("oauth/excluded-models/claude", ["*-preview"]);
  await call("/admin/v0/models/definitions?channel=claude");
  for (const kind of [
    "default",
    "default-raw",
    "override",
    "override-raw",
    "filter",
  ]) {
    await setConfig(`requests/payload/${kind}`, [
      {
        models: [{ name: "*", protocol: "openai" }],
        params:
          kind === "filter"
            ? ["metadata"]
            : { temperature: kind.endsWith("-raw") ? "0.7" : 0.7 },
      },
    ]);
    assert.equal((await readConfig(`requests/payload/${kind}`)).length, 1);
  }

  const form = new FormData();
  form.append(
    "file",
    new Blob(
      [
        JSON.stringify({
          type: "dashboard-test",
          email: "test@example.test",
          disabled: true,
          refresh_token: "synthetic-not-a-real-token",
        }),
      ],
      { type: "application/json" },
    ),
    "dashboard-test.json",
  );
  await call("/admin/v0/credentials", "POST", form, 200, { "If-None-Match": "*" });
  uploaded = true;
  const path = "/admin/v0/credentials/dashboard-test.json";
  const stored = async () => ({ "If-Match": `"${(await call(path)).document_hash}"` });
  const { credentials } = await call("/admin/v0/credentials?name=dashboard-test.json");
  assert.equal(credentials.length, 1);
  await call(`${path}/download`);
  await call(path, "PATCH", { disabled: false }, 428);
  await call(path, "PATCH", { disabled: false }, 200, await stored());
  assert.equal((await call(path)).disabled, false);
  await call(path, "PATCH", { note: "Disposable test", priority: 7 }, 200, await stored());
  assert.equal((await call(path)).note, "Disposable test");
  await call(`${path}/models`);
  await call(`${path}/cooldown/reset`, "POST");
  // A synthetic provider must not claim token refresh success.
  await call(`${path}/refresh`, "POST", undefined, 502);
  await call(path, "DELETE", undefined, 204, await stored());
  uploaded = false;

  for (const provider of ["codex", "claude"]) {
    const login = await call("/admin/v0/sign-ins", "POST", { provider, webui: true }, 202);
    const address = new URL(login.url);
    assert.equal(address.protocol, "https:");
    const signIn = `/admin/v0/sign-ins/${login.id}`;
    assert.equal((await call(signIn)).status, "pending");
    await call("/admin/v0/sign-ins/callback", "POST", {
      provider,
      state: address.searchParams.get("state"),
      error: "access_denied",
    });
    await call(signIn, "DELETE");
  }
  const invalidImport = new FormData();
  invalidImport.append(
    "file",
    new Blob(["{}"], { type: "application/json" }),
    "invalid.json",
  );
  await call("/admin/v0/credentials/imports", "POST", invalidImport, 400);
  const log = await call("/admin/v0/logs?limit=20");
  assert.ok(Array.isArray(log.lines));
  // `next` is relative to the listing.
  const next = log.links[0]?.href;
  const incremental = await call(next ? `/admin/v0/${next}` : "/admin/v0/logs?limit=20");
  assert.ok(Array.isArray(incremental.lines));
  await call("/admin/v0/logs/errors");
  await call(
    "/admin/v0/logs/requests/no-such-test-request",
    "GET",
    undefined,
    404,
  );
  console.log(
    `PASS: ${checks} endpoint checks, including write/readback, rejection, OAuth start/poll/callback/cancel, credential CRUD, and cursor logs.`,
  );
} finally {
  if (uploaded) {
    const path = "/admin/v0/credentials/dashboard-test.json";
    const { document_hash: hash } = await call(path);
    await call(path, "DELETE", undefined, 204, { "If-Match": `"${hash}"` });
  }
  await readConfig();
  assert.match(lastEtag ?? "", /^"\d+"$/, "restore needs the current global ETag");
  await call("/admin/v0/config/import", "POST", backup, 200, { "If-Match": lastEtag });
  const restored = await readConfig();
  for (const section of [
    "server",
    "management",
    "access",
    "routing",
    "observability",
  ]) {
    assert.deepEqual(restored[section], config[section], `Restore failed for ${section}`);
  }
  assert.equal(Object.values(restored["api-keys"] || {}).flat().length, 0);
  console.log(
    "PASS: original disposable settings restored from the admin export.",
  );
}
