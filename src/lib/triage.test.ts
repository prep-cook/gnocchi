import { strict as assert } from "node:assert";
import { test } from "node:test";
import { toRows, type Row } from "./accountRows.ts";
import { required } from "./api/credential.testSupport.ts";
import type { Credential } from "./api/credentials.ts";
import { LOW_FROM, type AccountRow, type CredState, type Limits } from "./credentials.ts";
import { barVariant, stepOf } from "./triage.ts";

const now = Date.parse("2026-11-08T12:00:00Z");
const at = (ms: number) => new Date(now + ms).toISOString();
const MIN = 60_000;

type Fields = Partial<Credential> & { used?: number };
/** Rows as the lists build them; `used` is the session window's use. */
function rowsOf(...accounts: Fields[]): Row[] {
  const used = new Map(accounts.map((a) => [a.name, a.used]));
  const limits = (a: Credential): Limits => {
    const n = used.get(a.name);
    return n === undefined
      ? null
      : { windows: [{ label: { name: "session" }, used: n, reset: at(60 * MIN) }], at: now };
  };
  const list = accounts.map(
    (a) => ({ ...required, id: a.name, auth_index: "", status: "active", ...a }) as Credential,
  );
  return toRows(list, { limits, hasSource: () => false }, now);
}
const cools = (name: string, ms: number, more: object = {}): Fields => ({
  name,
  cooldowns: [
    { scope: "credential", reason: "quota", retry_at: at(ms), remaining_seconds: 0, ...more },
  ],
});

test("every state the server can report has one group", () => {
  const cases: [Fields, string, string][] = [
    [{ name: "ready" }, "ready", "serving"],
    [{ name: "low", used: 92 }, "ready", "low"],
    [cools("limited", MIN, { recover_at: at(9 * MIN) }), "limited", "wait"],
    [cools("cooling", MIN), "cooling", "wait"],
    [{ name: "signIn", status: "error", status_message: "HTTP 401" }, "signIn", "act"],
    [
      { ...cools("verify", MIN), verification_url: "https://accounts.google.com/verify" },
      "verify",
      "act",
    ],
    [{ name: "unavailable", unavailable: true, status_message: "HTTP 503" }, "unavailable", "act"],
    [{ name: "error", status: "error", status_message: "HTTP 400" }, "error", "act"],
    [{ name: "disabled", disabled: true }, "disabled", "off"],
    [
      { name: "suspended", disabled: true, status_message: "account suspended" },
      "suspended",
      "act",
    ],
    // The server names a status this dashboard has no word for, so the type does not have it.
    [{ name: "new", status: "pending" as unknown as Credential["status"] }, "other", "act"],
  ];
  for (const [fields, state, step] of cases) {
    const [row] = rowsOf(fields);
    assert.deepEqual([row.view.state.state, stepOf(row.view)], [state, step], String(fields.name));
  }
});

test("a bar is amber exactly where its account is low, and red once the window is used up", () => {
  const listed = [LOW_FROM - 0.1, LOW_FROM, 93].map((used) => {
    const [row] = rowsOf({ name: "a", used });
    return [stepOf(row.view), barVariant(used)];
  });
  assert.deepEqual(listed, [
    ["serving", "neutral"],
    ["low", "warning"],
    ["low", "warning"],
  ]);
  assert.deepEqual([99.9, 100, 104].map(barVariant), ["warning", "error", "error"]);
});

test("a state added to the dashboard's reading but not to the groups needs a person", () => {
  const state = { lamp: "off", state: "paused", detail: "" } as unknown as CredState;
  const view = { low: false, state } as AccountRow;
  assert.equal(stepOf(view), "act");
});
