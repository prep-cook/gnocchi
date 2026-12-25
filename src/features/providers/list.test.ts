import assert from "node:assert/strict";
import { test } from "node:test";
import { entryId, showOf, type Entry } from "../../lib/providerGroups.ts";
import { keyStepOf } from "../../lib/triage.ts";
import { closedAdding, countBy, inScope, itemsOf, placesOf, type Item } from "./list.ts";

const traffic = (total: number, failed: number) => ({
  total: [total],
  failed: [failed],
  times: [""],
});
const entry = (name: string, over: Partial<Entry> = {}): Entry => ({
  family: "claude",
  index: 0,
  group: { "@id": `provider-${name}`, name },
  name,
  keys: [{ key: { "api-key": "k" }, traffic: null }],
  traffic: null,
  isReported: true,
  ...over,
});

const ready = entry("team");
const off = entry("off", { group: { "@id": "provider-off", name: "off", disabled: true } });
const empty = entry("empty", { keys: [] });
const failing = entry("down", { keys: [{ key: {}, traffic: traffic(4, 2) }] });
const some = entry("half", {
  family: "codex",
  group: {
    "@id": "provider-half",
    name: "half",
    "base-url": "https://relay.example.invalid/v1",
  },
  keys: [
    { key: {}, traffic: traffic(4, 2) },
    { key: {}, traffic: traffic(4, 0) },
  ],
});
const all = [ready, off, empty, failing, some];
const unread = entry("unread", { isReported: false });
const errors = entry("shaky", { keys: [{ key: {}, traffic: traffic(9, 1) }] });
const noModels = entry("bare", { family: "openai-compatibility" });

test("showOf names the status the group's lamp shows", () => {
  assert.deepEqual(all.map(showOf), ["ready", "disabled", "noKeys", "failing", "someFailing"]);
});

test("every status has its group in the list, unknown one of its own", () => {
  const every = [...all, unread, errors, noModels];
  assert.deepEqual(
    every.map((e) => [showOf(e), keyStepOf(showOf(e))]),
    [
      ["ready", "serving"],
      ["disabled", "off"],
      ["noKeys", "act"],
      ["failing", "act"],
      ["someFailing", "partly"],
      ["unknown", "unknown"],
      ["errors", "serving"],
      ["noModels", "act"],
    ],
  );
});

/** The table's rows in short: a header with its count, or the name of a group. */
const written = (items: Item[]) =>
  items.map((i) => (i.kind === "step" ? `${i.step} ${i.ids.length}` : i.entry.name));

test("the groups are listed under their headers, and a folded header stands alone", () => {
  const every = [...all, unread];
  const rows = ["act 2", "empty", "down", "partly 1", "half", "serving 1", "team"];
  assert.deepEqual(written(itemsOf(every)), [...rows, "unknown 1", "unread", "off 1", "off"]);
  const folded = itemsOf(every, placesOf(every), new Set(["act", "off"] as const));
  assert.deepEqual(written(folded), ["act 2", ...rows.slice(3), "unknown 1", "unread", "off 1"]);
  // The arrow keys move between the rows that are listed.
  assert.deepEqual(
    folded.flatMap((i) => (i.kind === "entry" ? [i.order] : [])),
    [0, 1, 2],
  );
});

test("a held group keeps its place and stays under its filters while its state changes", () => {
  const before = placesOf([ready, some]);
  const broken = { ...ready, name: "renamed", keys: failing.keys };
  const now = [broken, some];
  const places = placesOf(now, before, [entryId(ready)]);
  assert.deepEqual(written(itemsOf(now, places)), ["partly 1", "half", "serving 1", "renamed"]);
  const found = (show: "ready" | "failing", search: string) =>
    inScope(now, { provider: "", show, search }, places).map((e) => e.name);
  assert.deepEqual(found("ready", "team"), ["renamed"]);
  assert.deepEqual(found("failing", "renamed"), ["renamed"]);
  // Let go, it is listed by its state at the next change.
  const later = placesOf([...now], places);
  assert.deepEqual(written(itemsOf(now, later)), ["act 1", "renamed", "partly 1", "half"]);
  assert.deepEqual(inScope(now, { provider: "", show: "ready", search: "" }, later), []);
});

test("inScope filters by family, status and a search over name and endpoint", () => {
  assert.deepEqual(inScope(all, { provider: "codex", show: "", search: "" }), [some]);
  assert.deepEqual(inScope(all, { provider: "", show: "disabled", search: "" }), [off]);
  assert.deepEqual(inScope(all, { provider: "", show: "", search: "RELAY v1" }), [some]);
  assert.deepEqual(inScope(all, { provider: "", show: "", search: "team" }), [ready]);
});

test("countBy counts the groups under each key", () => {
  assert.deepEqual(
    [...countBy(all, (e) => e.family)],
    [
      ["claude", 4],
      ["codex", 1],
    ],
  );
});

test("a group just added is in the list whatever was filtered; a cancelled form keeps the filters", () => {
  const hash = { add: "codex", provider: "claude", show: "failing", q: "relay" };
  const cleared = { add: undefined, provider: undefined, show: undefined, q: undefined };
  assert.deepEqual({ ...hash, ...closedAdding(true) }, cleared);
  assert.deepEqual({ ...hash, ...closedAdding(false) }, { ...hash, add: undefined });
});
