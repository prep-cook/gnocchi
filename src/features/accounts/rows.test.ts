import assert from "node:assert/strict";
import { test } from "node:test";
import { toRows, type Row } from "../../lib/accountRows.ts";
import { required } from "../../lib/api/credential.testSupport.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import {
  asPicked,
  compareRows,
  draftOf,
  draftPatch,
  fieldPatch,
  fieldsOf,
  pruneSelection,
  isFor,
  isIn,
  rowMatcher,
  namedFiles,
  notShown,
  onePerFile,
  pickHashes,
  reach,
  redraft,
  stateFilterOf,
  tellApart,
  tick,
  toSwitch,
  unpick,
} from "./rows.ts";

const account = (fields: Partial<Credential>) =>
  ({
    ...required,
    id: fields.name ?? "",
    auth_index: "",
    status: "active",
    ...fields,
  }) as Credential;
const quota = { limits: () => null, hasSource: () => false };
const rows = (list: Partial<Credential>[]) => toRows(list.map(account), quota, 0);
const keys = (list: Row[]) => list.map((r) => r.account.auth_index);
const pick = (list: Row[], ...indexes: string[]) =>
  new Set(list.filter((r) => indexes.includes(r.account.auth_index)).map((r) => r.key));

test("search matches every word in the name, email or note, ignoring case", () => {
  const [r] = rows([{ name: "codex-a.json", email: "Ada@example.invalid", note: "team seat" }]);
  assert.equal(rowMatcher("")(r), true);
  assert.equal(rowMatcher("ada TEAM")(r), true);
  assert.equal(rowMatcher("codex-a")(r), true);
  assert.equal(rowMatcher("ada backup")(r), false);
});

test("search finds a Copilot account by its short and its full provider name", () => {
  const [r] = rows([{ name: "a.json", email: "octo", provider: "copilot" }]);
  assert.equal(rowMatcher("Copilot")(r), true);
  assert.equal(rowMatcher("GitHub Copilot")(r), true);
  assert.equal(rowMatcher("GitHub Codex")(r), false);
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
  const mixed = new Set([hidden.key, "claude:a", "claude:gone"]);
  assert.deepEqual([...pruneSelection([hidden], mixed, ["claude:a"])], [hidden.key, "claude:a"]);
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

test("needs handling sorts first, then the soonest back, then the rest by name, off last", () => {
  const cools = (minutes: number) => ({
    cooldowns: [{ scope: "credential", retry_at: new Date(minutes * 60_000).toISOString() }],
  });
  const list = rows([
    { name: "off", auth_index: "off", disabled: true },
    { name: "late", auth_index: "late", ...cools(90) } as Partial<Credential>,
    { name: "ready-b", auth_index: "ready-b" },
    { name: "soon", auth_index: "soon", ...cools(5) } as Partial<Credential>,
    { name: "ready-a", auth_index: "ready-a" },
    { name: "broken", auth_index: "broken", status: "error", status_message: "HTTP 400" },
  ]);
  assert.deepEqual(keys([...list].sort(compareRows)), [
    "broken",
    "soon",
    "late",
    "ready-a",
    "ready-b",
    "off",
  ]);
});

test("ticking all adds the rows shown and unticking removes only those", () => {
  const list = rows(["ada-1", "ada-2", "bob-1"].map((name) => ({ name, auth_index: name })));
  const search = (text: string) => list.filter(rowMatcher(text)).map((r) => r.key);
  const all = list.map((r) => r.key);
  const both = tick(tick(new Set(), search("ada"), true), search("bob"), true);
  assert.deepEqual(both, pick(list, "ada-1", "ada-2", "bob-1"));
  assert.equal(notShown(both, search("bob")), 2);
  assert.equal(notShown(both, all), 0);
  assert.deepEqual(tick(both, search("bob"), false), pick(list, "ada-1", "ada-2"));
});

test("a delete names five accounts, first those that go only because their file does", () => {
  const own = rows(["a", "b", "c", "d", "e"].map((name) => ({ name, auth_index: name })));
  const shared = rows([
    { name: "shared", auth_index: "1" },
    { name: "shared", auth_index: "2" },
  ]);
  const files = [...own.map((r) => [r]), shared];
  const selected = new Set([...pick(own, "a", "b", "c", "d", "e"), ...pick(shared, "1")]);
  const { named, more } = namedFiles(files, selected);
  assert.deepEqual(named.map(keys), [["1", "2"], ["a"], ["b"], ["c"]]);
  assert.equal(more, 2);
  assert.deepEqual(namedFiles([shared], selected), { named: [shared], more: 0 });
  const seven = rows(Array.from({ length: 7 }, (_, i) => ({ name: "one", auth_index: `${i}` })));
  const cut = namedFiles([seven], new Set());
  assert.deepEqual([cut.named[0].length, cut.more], [5, 2]);
});

test("the state filter puts a low account among the ready ones and ignores an unknown value", () => {
  const list = rows([
    { name: "off", auth_index: "off", disabled: true },
    { name: "ready", auth_index: "ready" },
    { name: "low", auth_index: "low" },
    { name: "broken", auth_index: "broken", status: "error", status_message: "HTTP 400" },
  ]).map((r) =>
    r.account.auth_index === "low" ? { ...r, view: { ...r.view, low: true, left: 5 } } : r,
  );
  const shown = (value?: string) => keys(list.filter((r) => isIn(r, stateFilterOf(value)))).sort();
  assert.deepEqual(shown("serving"), ["low", "ready"]);
  assert.deepEqual(shown("act"), ["broken"]);
  assert.deepEqual(shown("off"), ["off"]);
  assert.deepEqual(shown("wait"), []);
  assert.equal(shown("nonsense").length, 4);
  assert.equal(shown().length, 4);
});

test("accounts of one provider with one name are told apart by plan, else by file", () => {
  const plan = (plan_type: string) => ({ id_token: { plan_type } });
  const list = rows([
    { name: "a.json", auth_index: "a", email: "two@x.example", ...plan("pro") },
    { name: "b.json", auth_index: "b", email: "two@x.example", ...plan("team") },
    { name: "c.json", auth_index: "c", email: "same@x.example", ...plan("pro") },
    { name: "d.json", auth_index: "d", email: "same@x.example", ...plan("pro") },
    { name: "e.json", auth_index: "e", email: "one@x.example" },
    { name: "f.json", auth_index: "f", email: "two@x.example", provider: "other" },
  ]);
  const apart = tellApart(list);
  const told = Object.fromEntries(list.map((r) => [r.account.auth_index, apart.get(r.key) ?? ""]));
  assert.deepEqual(told, { a: "Pro", b: "Team", c: "c.json", d: "d.json", e: "", f: "" });
});
