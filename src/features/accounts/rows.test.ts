import assert from "node:assert/strict";
import { test } from "node:test";
import { toRows, type Row } from "../../lib/accountRows.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import {
  accountsHref,
  asPicked,
  comparators,
  draftOf,
  draftPatch,
  fieldPatch,
  fieldsOf,
  pruneSelection,
  isFor,
  matches,
  onePerFile,
  pickHashes,
  reach,
  redraft,
  toSwitch,
  unpick,
} from "./rows.ts";

const account = (fields: Partial<Credential>) =>
  ({ id: fields.name ?? "", auth_index: "", status: "active", ...fields }) as Credential;
const quota = { limits: () => null, hasSource: () => false };
const rows = (list: Partial<Credential>[]) => toRows(list.map(account), quota, 0);
const keys = (list: Row[]) => list.map((r) => r.account.auth_index);
const pick = (list: Row[], ...indexes: string[]) =>
  new Set(list.filter((r) => indexes.includes(r.account.auth_index)).map((r) => r.key));

test("search matches every word in the name, email or note, ignoring case", () => {
  const [r] = rows([{ name: "codex-a.json", email: "Ada@example.invalid", note: "team seat" }]);
  assert.equal(matches(r, ""), true);
  assert.equal(matches(r, "ada TEAM"), true);
  assert.equal(matches(r, "codex-a"), true);
  assert.equal(matches(r, "ada backup"), false);
});

test("a batch reaches every account of each file that holds a selected one", () => {
  const list = rows([
    { name: "shared.json", auth_index: "1" },
    { name: "shared.json", auth_index: "2", disabled: true },
    { name: "own.json", auth_index: "3" },
    { name: "config", auth_index: "4", runtime_only: true },
    { name: "config", auth_index: "5", runtime_only: true },
  ]);
  assert.deepEqual(reach(list, pick(list, "1", "4")).map(keys), [["4"], ["1", "2"]]);
});

test("switching reaches only files with a selected account to change, and skips done ones", () => {
  const list = rows([
    { name: "shared.json", auth_index: "1" },
    { name: "shared.json", auth_index: "2", disabled: true },
    { name: "off.json", auth_index: "3", disabled: true },
  ]);
  const selected = pick(list, "1", "3");
  const files = reach(list, selected);
  assert.deepEqual(keys(toSwitch(files, selected, true)), ["1"]);
  assert.deepEqual(keys(toSwitch(files, selected, false)), ["3"]);
});

test("saving fields trims the note and sends null only for a number that was set", () => {
  const a = account({ name: "a.json", priority: 3, note: "x" });
  assert.deepEqual(
    fieldPatch(fieldsOf(a), { note: " team ", priority: null, weight: null, request_retry: 2 }),
    { note: "team", priority: null, request_retry: 2 },
  );
});

test("a write is busy at its own button and for its own accounts only", () => {
  const enabling = { id: "enable", keys: new Set(["b", "c"]) };
  assert.equal(isFor(enabling, "enable", new Set(["a", "b"])), true);
  assert.equal(isFor(enabling, "enable", new Set(["a"])), false);
  assert.equal(isFor(enabling, "disable", new Set(["b"])), false);
  assert.equal(isFor({ id: "upload", keys: new Set() }, "upload"), true);
});

test("selection drops disappeared accounts and keeps the others", () => {
  const [runtime, hidden] = rows([
    { name: "a", auth_index: "1", runtime_only: true },
    { name: "b", auth_index: "2", provider: "claude" },
  ]);
  const selected = new Set([runtime.key, hidden.key]);
  const pruned = pruneSelection([hidden], selected);
  assert.deepEqual([...pruned], [hidden.key]);
  assert.equal(pruneSelection([hidden], pruned), pruned);
  assert.equal(pruneSelection([], pruned).size, 0);
});

test("saving a note sends only fields changed from the form snapshot", () => {
  const saved = fieldsOf(account({ note: "old", priority: 3, weight: 2, request_retry: 1 }));
  assert.deepEqual(fieldPatch(saved, { ...saved, note: " team " }), { note: "team" });
  assert.deepEqual(fieldPatch(saved, { ...saved, priority: null }), { priority: null });
  assert.deepEqual(fieldPatch(saved, { ...saved, weight: 0 }), { weight: 0 });
  assert.deepEqual(fieldPatch(saved, { ...saved, note: " old " }), {});
  assert.deepEqual(fieldPatch(saved, saved), {});
  const submitted = { ...saved, note: " team " };
  assert.deepEqual(fieldPatch(submitted, { ...submitted, priority: 4 }), { priority: 4 });
});

test("a managed and an external file of one name are two files, each named by its id", () => {
  const list = rows([
    { id: "/other/a.json", name: "a.json", path: "/other/a.json", auth_index: "1" },
    { id: "a.json", name: "a.json", path: "/auth/a.json", auth_index: "1" },
  ]);
  const own = list.find((r) => r.id === "a.json")!;
  const selected = new Set([own.key]);
  assert.deepEqual(reach(list, selected), [[own]]);
  const named = (files: Row[]) => onePerFile(files, selected).map((a) => a.id);
  assert.deepEqual(named(reach(list, selected).flat()), ["a.json"]);
  assert.deepEqual(named(toSwitch(reach(list, selected), selected, true)), ["a.json"]);
});

test("a selected account keeps the hash it was selected with", () => {
  const at = (a: string, b: string) =>
    rows([
      { id: "a.json", name: "a.json", document_hash: a },
      { id: "b.json", name: "b.json", document_hash: b },
    ]);
  const [a, b] = at("a1", "b1");
  const first = pickHashes(new Map(), [a, b], new Set([a.key]));
  const later = at("a2", "b2");
  assert.equal(pickHashes(first, later, new Set([a.key])), first);
  const both = pickHashes(first, later, new Set([a.key, b.key]));
  const hashes = asPicked(later, both).map((r) => r.account.document_hash);
  assert.deepEqual(hashes, ["a1", "b2"]);
  const written = pickHashes(unpick(both, [a.account]), later, new Set([a.key, b.key]));
  assert.deepEqual([...written.values()].sort(), ["a2", "b2"]);
  assert.equal(pickHashes(both, later, new Set()).size, 0);
});

test("a refused form keeps what was typed and takes the rest from the server", () => {
  const read = account({ note: "old", priority: 3, document_hash: "1" });
  const typed = { ...draftOf(read), values: { ...draftOf(read).values, note: "mine" } };
  assert.equal(typed.account.document_hash, "1");
  const now = account({ note: "theirs", priority: 7, document_hash: "2" });
  const again = redraft(typed, now);
  assert.deepEqual(again, { account: now, values: { ...draftOf(now).values, note: "mine" } });
  assert.deepEqual(draftPatch(again), { note: "mine" });
  // After a save only what was typed since it went out is still an edit.
  const saved = account({ note: "mine", priority: 3, document_hash: "3" });
  const meanwhile = { ...typed, values: { ...typed.values, weight: 2 } };
  assert.deepEqual(draftPatch(redraft(meanwhile, saved, typed.values)), { weight: 2 });
});

test("needs handling sorts first, then the soonest back, then the rest, off last", () => {
  const cools = (minutes: number) => ({
    cooldowns: [{ scope: "credential", retry_at: new Date(minutes * 60_000).toISOString() }],
  });
  const list = rows([
    { name: "off", auth_index: "off", disabled: true },
    { name: "late", auth_index: "late", ...cools(90) } as Partial<Credential>,
    { name: "ready", auth_index: "ready" },
    { name: "soon", auth_index: "soon", ...cools(5) } as Partial<Credential>,
    { name: "broken", auth_index: "broken", status: "error", status_message: "HTTP 400" },
  ]);
  assert.deepEqual(keys([...list].sort(comparators.state)), [
    "broken",
    "soon",
    "late",
    "ready",
    "off",
  ]);
});

test("a link to an account keeps its provider and the search", () => {
  assert.equal(accountsHref("claude"), "#accounts?provider=claude");
  assert.equal(
    accountsHref("claude", "a b", "x/y.json"),
    "#accounts/x%2Fy.json?provider=claude&q=a+b",
  );
});
