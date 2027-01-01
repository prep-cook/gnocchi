import assert from "node:assert/strict";
import { test } from "node:test";
import type { Credential } from "../../lib/api/credentials.ts";
import type { Limits } from "../../lib/credentials.ts";
import type { QuotaError } from "../../lib/quota.ts";
import type { Ctx, Flow } from "./settle.ts";

// Load the API boundary only after supplying the page address it reads at module initialization.
Object.assign(globalThis, { location: { href: "http://cpa.test/management.html" } });
const { commit, confirm, latestFlow } = await import("./settle.ts");
const { serverKeys } = await import("../../app/serverQueries.ts");

const added = { name: "new.json", provider: "claude" } as Credential;
const flow = { id: 1, provider: "claude", phase: "wait", seen: new Map() } as unknown as Flow;

/** A confirmed sign-in whose account list is still on its way, and the accounts it had checked. */
function confirming(read?: Limits) {
  const checked: string[] = [];
  const reread: unknown[] = [];
  let answer = () => {};
  const list = new Promise<{ credentials: Credential[] }>((resolve) => {
    answer = () => resolve({ credentials: [added] });
  });
  const ctx = {
    latest: latestFlow(),
    setFlow: () => undefined,
    queryClient: {
      fetchQuery: () => list,
      invalidateQueries: ({ queryKey }: { queryKey: unknown }) =>
        Promise.resolve(reread.push(queryKey)),
    },
    quota: {
      canCheck: () => true,
      check: (a: Credential) => {
        checked.push(a.name);
        return Promise.resolve(read);
      },
    },
  } as unknown as Ctx;
  commit(ctx, flow);
  const done = confirm(ctx, flow.id);
  return { ctx, checked, reread, done, answer };
}

test("a confirmed sign-in names the new account, reads its usage once and rereads the prices", async () => {
  const { ctx, checked, reread, done, answer } = confirming();
  answer();
  await done;
  assert.deepEqual(checked, ["new.json"]);
  assert.deepEqual(reread, [serverKeys.modelPrices]);
  assert.equal(ctx.latest.get()?.phase, "ok");
  assert.equal(ctx.latest.get()?.account, added);
});

test("a wizard closed while the accounts are reread has nothing checked", async () => {
  const { ctx, checked, done, answer } = confirming();
  commit(ctx, null);
  answer();
  await done;
  assert.deepEqual(checked, []);
  assert.equal(ctx.latest.get(), null);
});

test("only a token that the usage read finds rejected makes the sign-in refused", async () => {
  const phaseAfter = async (error: QuotaError) => {
    const { ctx, done, answer } = confirming({ error });
    answer();
    await done;
    return ctx.latest.get()?.phase;
  };
  assert.equal(await phaseAfter({ reason: "usageDenied", status: 403 }), "refused");
  assert.equal(await phaseAfter({ reason: "tokenRefused" }), "refused");
  assert.equal(await phaseAfter({ reason: "verify" }), "refused");
  assert.equal(await phaseAfter({ reason: "status", status: 403 }), "ok");
});
