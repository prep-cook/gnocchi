import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { entriesOf, showOf, shows } from "../../src/lib/providerGroups.ts";
import { clientKeyUsage, countOf, createRefusals, dropCounts } from "./clientKeys.mjs";
import { DELETED_KEY } from "./costs.mjs";
import { clientKeyOf } from "./scenario.mjs";
import { startMock } from "./start.mjs";

// A module that makes the server's clock run a minute for every millisecond.
const CLOCK =
  "const real = Date.now, start = real(); Date.now = () => start + (real() - start) * 60000;";
const FAST = `data:text/javascript,${encodeURIComponent(CLOCK)}`;

/** The statuses of the key groups the mock serves, as the pages work them out. */
async function keyShows(read) {
  const config = await (await read("config/effective")).json();
  const answer = await read("usage/upstream-keys");
  const isDown = answer.status === 502;
  if (isDown) return entriesOf(config, undefined, String).flatMap(([, g]) => g.map(showOf));
  assert.equal(answer.status, 200);
  const usage = {};
  for (const { provider, auth_index, ...counts } of (await answer.json()).upstream_keys)
    (usage[provider] ??= {})[auth_index] = counts;
  return entriesOf(config, usage, String).flatMap(([, groups]) => groups.map(showOf));
}

const reader = (base) => (path) =>
  fetch(`${base}/admin/v0/${path}`, { headers: { Authorization: "Bearer mock" } });

test("the cases scenario serves every state and does not change", async () => {
  const { child, base } = await startMock(["--scenario", "cases"], ["--import", FAST]);
  const read = reader(base);
  try {
    const { credentials } = await (await read("credentials")).json();
    assert.equal(credentials.length, 42);
    assert.equal(new Set(credentials.map((a) => a.id)).size, 42);
    assert.ok(credentials.every((a) => /^[0-9a-f]{64}$/.test(a.document_hash)));
    const count = (is) => credentials.filter(is).length;
    const waits = (a, scope) => a.cooldowns.some((c) => c.scope === scope);
    assert.deepEqual(
      {
        disabled: count((a) => a.disabled),
        waiting: count((a) => waits(a, "credential")),
        modelWaiting: count((a) => waits(a, "model")),
        broken: count((a) => a.status === "error" && !waits(a, "credential")),
        copilot: count((a) => a.provider === "copilot"),
      },
      { disabled: 3, waiting: 6, modelWaiting: 1, broken: 5, copilot: 2 },
    );
    // Past several ten-minute borders, where generated accounts start a new bucket.
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual((await (await read("credentials")).json()).credentials, credentials);
    const { "api-keys": keys } = await (await read("config/effective")).json();
    const idsOf = async (provider) =>
      (await (await read(`models/definitions?channel=${provider}`)).json()).models.map((m) => m.id);
    const providers = [...new Set(credentials.map((a) => a.provider))];
    // Provider not connected: Meta has a model, but neither an account nor a key.
    assert.deepEqual(await idsOf("meta"), ["muse-spark"]);
    assert.ok(!providers.includes("meta"));
    assert.deepEqual(keys.meta ?? [], []);
    // Only AI Studio's catalog has this model: no key lists it, and no provider with an account
    // has it.
    const lite = "gemini-2.5-flash-lite";
    assert.ok((await idsOf("aistudio")).includes(lite));
    assert.ok(!providers.includes("aistudio"));
    for (const provider of providers) assert.ok(!(await idsOf(provider)).includes(lite), provider);
    assert.deepEqual(keys.interactions ?? [], []);
    assert.equal(keys.gemini.length, 2);
    assert.ok(keys.gemini.every((group) => group.models.length > 0));
    const listed = Object.values(keys).flatMap((groups) => groups.flatMap((g) => g.models ?? []));
    assert.ok(listed.every((model) => model.name !== lite && model.alias !== lite));
    // Unknown is what every group that could serve is while no report has been read.
    const known = shows.filter((show) => show !== "unknown");
    // Two groups are ready: one with the whole catalog, one with a model list.
    assert.deepEqual((await keyShows(read)).sort(), [...known, "ready"].sort());
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("a device sign-in restores the signed-out account, the next adds one", async () => {
  const { child, base } = await startMock(["--scenario", "cases"], ["--import", FAST]);
  const read = reader(base);
  const copilots = async () => {
    const { credentials } = await (await read("credentials")).json();
    const own = credentials.filter((a) => a.provider === "copilot");
    return Object.fromEntries(own.map((a) => [a.email, a.status]));
  };
  const signIn = async () => {
    const started = await fetch(`${base}/admin/v0/sign-ins`, {
      method: "POST",
      headers: { Authorization: "Bearer mock" },
      body: JSON.stringify({ provider: "copilot" }),
    });
    const { id } = await started.json();
    // On the fast clock the approval is a fraction of a millisecond away.
    await new Promise((resolve) => setTimeout(resolve, 5));
    return (await (await read(`sign-ins/${id}`)).json()).status;
  };
  try {
    assert.deepEqual(await copilots(), { "octo-studio": "active", "octo-workshop": "error" });
    assert.equal(await signIn(), "completed");
    const restored = { "octo-studio": "active", "octo-workshop": "active" };
    assert.deepEqual(await copilots(), restored);
    assert.equal(await signIn(), "completed");
    assert.deepEqual(await copilots(), { ...restored, "octo-new": "active" });
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("an account lists its models with the excluded ones marked, and a test of it says how it went", async () => {
  const { child, base } = await startMock(["--scenario", "cases"]);
  const read = reader(base);
  const post = async (file, action, body = {}) => {
    const response = await fetch(`${base}/admin/v0/credentials/${file}.json/${action}`, {
      method: "POST",
      headers: { Authorization: "Bearer mock" },
      body: JSON.stringify(body),
    });
    return [response.status, await response.json()];
  };
  const modelsOf = async (file) => {
    const { models } = await (await read(`credentials/${file}.json/models`)).json();
    return models.map(({ id, excluded, testable }) => [id, excluded, testable]);
  };
  const linkOf = async (file) => {
    const { credentials } = await (await read("credentials")).json();
    return credentials.find(({ name }) => name === `${file}.json`).verification_url;
  };
  try {
    const own = "codex-docs-bot@studio.example";
    const detail = await (await read(`credentials/${own}.json`)).json();
    assert.deepEqual(detail.excluded_models, ["gpt-5-m*"]);
    assert.deepEqual(await modelsOf(own), [
      ["gpt-5-codex", false, true],
      ["gpt-5", false, true],
      ["gpt-5-mini", true, false],
    ]);
    assert.deepEqual(await modelsOf("codex-spare-02@studio.example"), []);

    const [status, works] = await post(own, "test", { model: "gpt-5" });
    assert.equal(status, 200);
    assert.deepEqual([works.ok, works.model, works.error], [true, "gpt-5", null]);
    const [denied, { errors }] = await post(own, "test", { model: "gpt-5-mini" });
    assert.deepEqual([denied, errors[0].code, errors[0].pointer], [400, "invalid_value", "/model"]);
    for (const off of ["codex-spare-02@studio.example", "copilot-octo-workshop"]) {
      const [conflict, answer] = await post(off, "test");
      assert.deepEqual([conflict, answer.errors[0].code], [409, "credential_unavailable"]);
    }
    const [, waits] = await post("codex-ci-runner@studio.example", "test");
    assert.deepEqual([waits.ok, waits.status, waits.model], [false, 503, "gpt-5-codex"]);

    const asked = "antigravity-ag-research@studio.example";
    assert.equal(await linkOf(asked), null);
    const [, { status: answered, verification_url: link }] = await post(asked, "test");
    assert.equal(answered, 403);
    assert.match(link, /^https:\/\/accounts\.google\.com\//);
    assert.equal(await linkOf(asked), link);
    await post(asked, "cooldown/reset");
    assert.equal(await linkOf(asked), null);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("the renewal of a service account is refused, and its document stays", async () => {
  const { child, base } = await startMock(["--scenario", "cases"]);
  const send = (method, path) =>
    fetch(`${base}/admin/v0/credentials${path}`, {
      method,
      headers: { Authorization: "Bearer mock" },
    });
  const vertex = async () =>
    (await (await send("GET", "")).json()).credentials.find((a) => a.provider === "vertex");
  try {
    const before = await vertex();
    const refused = await send("POST", `/${encodeURIComponent(before.id)}/refresh`);
    assert.equal(refused.status, 409);
    assert.equal((await refused.json()).errors[0].code, "not_renewable");
    assert.equal((await vertex()).document_hash, before.document_hash);
  } finally {
    child.kill();
  }
});

test("the live view is switched on and has requests to show", async () => {
  const { child, base } = await startMock(["--scenario", "cases"]);
  try {
    const { observability } = await (await reader(base)("config/effective")).json();
    assert.equal(observability.usage["usage-statistics-enabled"], true);
    const records = [];
    for (let i = 0; i < 20; i++) {
      const answer = await fetch(`${base}/admin/v0/usage/queue/drain?count=500`, {
        method: "POST",
        headers: { Authorization: "Bearer mock" },
      });
      records.push(...(await answer.json()).records);
    }
    assert.ok(new Set(records.map((r) => r.model)).size > 1);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("--no-key-usage leaves the key groups that could serve unknown", async () => {
  const { child, base } = await startMock(["--scenario", "cases", "--no-key-usage"]);
  try {
    const read = reader(base);
    assert.equal((await read("usage/upstream-keys")).status, 502);
    const found = await keyShows(read);
    const unused = ["noKeys", "noModels", "disabled"];
    assert.deepEqual(new Set(found), new Set(["unknown", ...unused]));
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("the mock has a client key in every state, by default too", async () => {
  const { child, base } = await startMock();
  try {
    const { client_keys } = await (await reader(base)("usage/client-keys")).json();
    assert.deepEqual(
      new Set(client_keys.map((key) => key.state)),
      new Set(["ready", "limit_reached", "expired", "disabled"]),
    );
    assert.ok(client_keys.some((key) => key.resets_at));
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("a count is of one kind and one period, and starts anew with another", () => {
  const month = { usd: 10, reset: "month" };
  let counts;
  const start = () => (counts = new Map([["a", { of: countOf(month), used: 3.2 }]]));
  /** What the key used once `limit` is written. */
  const costOf = (limit) => {
    const entries = [{ "@id": "a", limit }];
    dropCounts(entries, counts);
    return clientKeyUsage(entries, counts)[0];
  };
  start();
  const kept = costOf({ usd: 20, reset: "month" });
  assert.deepEqual(kept.cost_usd, { used: "3.200000000", limit: "20.000000000" });
  assert.equal(kept.tokens, null);
  assert.equal(costOf({ usd: 3, reset: "month" }).state, "limit_reached");
  assert.equal(costOf({ usd: 10, reset: "day" }).cost_usd.used, "0.000000000");
  // A count that started anew stays gone when its limit comes back.
  assert.equal(costOf(month).cost_usd.used, "0.000000000");
  start();
  assert.deepEqual(costOf({ tokens: 5, reset: "month" }).tokens, { used: 0, limit: 5 });
});

test("the mock refuses a limit the server would not store", async () => {
  const { child, base } = await startMock();
  try {
    const { headers } = await reader(base)("config/effective");
    const put = async (limit) => {
      const spec = { key: "sk-limit-0123456789", limit };
      const answer = await fetch(`${base}/admin/v0/config/apply?dry_run=true`, {
        method: "POST",
        headers: { Authorization: "Bearer mock", "If-Match": headers.get("etag") },
        body: JSON.stringify({ ops: [{ op: "put", kind: "client-key", id: "limited", spec }] }),
      });
      return [answer.status, (await answer.json()).errors?.[0].pointer];
    };
    assert.deepEqual(await put({ tokens: 5, reset: "never" }), [200, undefined]);
    assert.deepEqual(await put({ tokens: 5 }), [422, "/limit/reset"]);
    assert.deepEqual(await put({ tokens: 0, reset: "never" }), [422, "/limit/tokens"]);
    assert.deepEqual(await put({ tokens: 1.5, reset: "never" }), [422, "/limit/tokens"]);
    assert.deepEqual(await put({ usd: 2.5, reset: "never" }), [200, undefined]);
    for (const usd of [0, -1, 0.0000001, 1_000_001, "5"])
      assert.deepEqual(await put({ usd, reset: "never" }), [422, "/limit/usd"]);
    assert.deepEqual(await put({ tokens: 5, usd: 5, reset: "never" }), [422, "/limit/usd"]);
    assert.deepEqual(await put({ reset: "never" }), [422, "/limit/tokens"]);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("the costs add up to one total however they are grouped, and a bad query is refused", async () => {
  const { child, base } = await startMock();
  const read = reader(base);
  const nanos = (usd) => BigInt(usd.replace(".", ""));
  try {
    const totals = [];
    for (const group of ["day", "client_key", "provider", "model"]) {
      const { rows, ...sums } = await (await read(`usage/costs?group=${group}`)).json();
      const added = rows.reduce((n, row) => n + nanos(row.cost_usd), 0n);
      assert.equal(added, nanos(sums.cost_usd), group);
      assert.equal(
        rows.reduce((n, row) => n + row.input_tokens, 0),
        sums.input_tokens,
      );
      totals.push(sums.cost_usd);
      if (group === "client_key")
        assert.ok(
          rows.some(({ value }) => value === "") && rows.some(({ value }) => value === DELETED_KEY),
        );
      // 30 days, some of which have no usage.
      if (group === "day") assert.ok(rows.length > 20 && rows.length < 30, String(rows.length));
    }
    assert.equal(new Set(totals).size, 1);
    assert.equal((await read("usage/costs?group=week")).status, 400);
    assert.equal((await read("usage/costs?from=2026-01-01&to=2026-04-01")).status, 400);
    assert.equal((await read("usage/costs?from=2026-01-02&to=2026-04-01")).status, 200);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("a deleted client key keeps its cost, and no other key gets it", async () => {
  const { child, base } = await startMock();
  const read = reader(base);
  const costs = async () => (await (await read("usage/costs?group=client_key")).json()).rows;
  try {
    const before = await costs();
    const answer = await read("config/effective");
    const id = (await answer.json()).access["api-keys"][0]["@id"];
    assert.ok(before.some(({ value }) => value === id));
    const deleted = await fetch(`${base}/admin/v0/config/apply`, {
      method: "POST",
      headers: { Authorization: "Bearer mock", "If-Match": answer.headers.get("etag") },
      body: JSON.stringify({ ops: [{ op: "delete", kind: "client-key", id }] }),
    });
    assert.equal(deleted.status, 200);
    assert.deepEqual(await costs(), before);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("ten wrong keys in a minute hold the address off the key lookup, a right one too", async () => {
  const { child, base } = await startMock();
  const lookUp = (key) =>
    fetch(`${base}/v1/key/usage`, { headers: { Authorization: `Bearer ${key}` } });
  const right = clientKeyOf("abcd");
  try {
    assert.equal((await lookUp(right)).status, 200);
    for (let i = 0; i < 10; i++) assert.equal((await lookUp(`wrong-${i}`)).status, 401);
    const held = await lookUp(right);
    assert.equal(held.status, 429);
    const seconds = Number(held.headers.get("retry-after"));
    assert.ok(Number.isInteger(seconds) && seconds > 0 && seconds <= 60, String(seconds));
    assert.match((await held.json()).error.message, /^Too many refused keys/);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});

test("an address is held for a minute from its first refusal, and alone", () => {
  const { count, held } = createRefusals();
  for (let i = 0; i < 9; i++) count("a", i * 1000);
  assert.equal(held("a", 9_000), 0);
  count("a", 9_000);
  assert.deepEqual([held("a", 9_000), held("b", 9_000), held("a", 59_001)], [51, 0, 1]);
  assert.equal(held("a", 60_000), 0);
  // The next minute counts anew.
  count("a", 60_000);
  assert.equal(held("a", 60_000), 0);
});

test("the model list refuses a client key that is off or expired", async () => {
  const { child, base } = await startMock();
  try {
    const answer = async (end) => {
      const headers = { Authorization: `Bearer ${clientKeyOf(end)}` };
      const response = await fetch(`${base}/v1/models`, { headers });
      return [response.status, (await response.json()).error?.message];
    };
    assert.deepEqual(await answer("abcd"), [200, undefined]);
    assert.deepEqual(await answer("def0"), [401, "API key has expired"]);
    assert.deepEqual(await answer("ef01"), [401, "API key is disabled"]);
  } finally {
    child.kill();
    await once(child, "exit");
  }
});
