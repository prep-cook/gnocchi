import { strict as assert } from "node:assert";
import { test } from "node:test";
import { showOf, toRows, type Row } from "./accountRows.ts";
import type { Credential } from "./api/credentials.ts";
import { LOW_FROM, type AccountRow, type CredState, type Limits } from "./credentials.ts";
import { barVariant, byStep, placesOf, stepCounts, stepLook, stepOf, steps } from "./triage.ts";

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
    (a) => ({ id: a.name, auth_index: "", status: "active", ...a }) as Credential,
  );
  return toRows(list, { limits, isLive: () => false, hasSource: () => false }, now);
}
const cools = (name: string, ms: number, more: object = {}): Fields => ({
  name,
  cooldowns: [
    { scope: "credential", reason: "quota", retry_at: at(ms), remaining_seconds: 0, ...more },
  ],
});
const names = (rows: Row[] | undefined) => rows?.map((r) => r.name);

test("every state the server can report has one group, colour and icon", () => {
  const cases: [Fields, string, string][] = [
    [{ name: "ready" }, "ready", "serving"],
    [{ name: "low", used: 92 }, "low", "low"],
    [cools("limited", MIN, { recover_at: at(9 * MIN) }), "limited", "wait"],
    [cools("cooling", MIN), "cooling", "wait"],
    [{ name: "signIn", status: "error", status_message: "HTTP 401" }, "signIn", "act"],
    [{ name: "unavailable", unavailable: true, status_message: "HTTP 503" }, "unavailable", "act"],
    [{ name: "error", status: "error", status_message: "HTTP 400" }, "error", "act"],
    [{ name: "disabled", disabled: true }, "disabled", "off"],
    // The server names a status this dashboard has no word for, so the type does not have it.
    [{ name: "new", status: "pending" as unknown as Credential["status"] }, "other", "act"],
  ];
  for (const [fields, show, step] of cases) {
    const [row] = rowsOf(fields);
    assert.deepEqual([showOf(row), stepOf(row.view)], [show, step], String(fields.name));
  }
  const looks = steps.map((s) => [s, stepLook[s].status, stepLook[s].icon]);
  assert.deepEqual(looks, [
    ["act", "failing", "repair"],
    ["wait", "cooling", "waiting"],
    ["low", "cooling", "lowQuota"],
    ["serving", "ready", "allClear"],
    ["off", "disabled", "switchedOff"],
  ]);
});

test("a bar is amber exactly where its account is low, and red once the window is used up", () => {
  const listed = [LOW_FROM - 0.1, LOW_FROM, 93].map((used) => {
    const [row] = rowsOf({ name: "a", used });
    return [showOf(row), barVariant(used)];
  });
  assert.deepEqual(listed, [
    ["ready", "neutral"],
    ["low", "warning"],
    ["low", "warning"],
  ]);
  assert.deepEqual([99.9, 100, 104].map(barVariant), ["warning", "error", "error"]);
});

test("a state added to the dashboard's reading but not to the groups needs a person", () => {
  const state = { lamp: "off", state: "paused", detail: "" } as unknown as CredState;
  const view = { low: false, state } as AccountRow;
  assert.deepEqual([stepOf(view), showOf({ view })], ["act", "other"]);
});

test("groups come in one order: soonest back first, fullest first, else as the list came", () => {
  const groups = byStep(
    rowsOf(
      cools("late", 90 * MIN),
      { name: "off", disabled: true },
      { name: "full", used: 86 },
      { name: "b" },
      { name: "a" },
      { name: "fullest", used: 99 },
      cools("soon", MIN),
    ),
  );
  assert.deepEqual([...groups.keys()], [...steps]);
  const listed = [...groups.values()].map(names);
  assert.deepEqual(listed, [[], ["soon", "late"], ["fullest", "full"], ["a", "b"], ["off"]]);
});

test("a held account keeps its place while its state changes, until it is let go", () => {
  const before = placesOf(rowsOf(cools("held", MIN), cools("other", 9 * MIN), { name: "ok" }));
  const later = rowsOf({ name: "held" }, { name: "other" }, { name: "ok" });
  const held = placesOf(later, before, ["held"]);
  const groups = byStep(later, held);
  assert.deepEqual(names(groups.get("wait")), ["held"]);
  assert.deepEqual(names(groups.get("serving")), ["ok", "other"]);
  assert.equal(held.get(later[0].key)?.show, "cooling");
  const released = byStep(later, placesOf(later, held));
  assert.deepEqual(names(released.get("wait")), []);
  assert.deepEqual(names(released.get("serving")), ["held", "ok", "other"]);
  // An account that was not listed before has no place to keep.
  assert.equal(placesOf(later, new Map(), ["held"]).get(later[0].key)?.step, "serving");
});

test("counts follow the state now while a held account keeps its place", () => {
  const before = placesOf(rowsOf(cools("held", MIN), { name: "ok" }));
  const later = rowsOf({ name: "held", status: "error", status_message: "boom" }, { name: "ok" });
  const places = placesOf(later, before, ["held"]);
  assert.deepEqual(names(byStep(later, places).get("wait")), ["held"]);
  assert.deepEqual(stepCounts(later), { act: 1, wait: 0, low: 0, serving: 1, off: 0 });
});
