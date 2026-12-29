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
  invalidField,
  ownOf,
  pruneSelection,
  isFor,
  refusalAt,
  type FieldValues,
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
  const typed = { ...fieldsOf(a), note: " team ", priority: null, request_retry: 2 };
  assert.deepEqual(fieldPatch(fieldsOf(a), typed), {
    note: "team",
    priority: null,
    request_retry: 2,
  });
});

const none = { proxy_url: null, prefix: null, headers: {}, excluded_models: [] };
const stored = {
  proxy_url: "socks5://127.0.0.1:1080",
  prefix: "team",
  headers: { "X-Team": "$secret", "X-Old": "$secret" },
  excluded_models: ["claude-3-*"],
};
const proxy = (address: string, user = "", password = "") => ({ address, user, password });

test("an account's settings fill the form, of the headers the names alone", () => {
  assert.deepEqual(ownOf(stored), {
    proxy: proxy("socks5://127.0.0.1:1080"),
    prefix: "team",
    headers: ["X-Team", "X-Old"],
    excluded: ["claude-3-*"],
  });
});

test("only the changed settings are sent; cleared ones as null, a removed header as empty", () => {
  const draft = draftOf(account({ name: "a.json" }), ownOf(stored));
  assert.deepEqual(draftPatch(draft), {});
  const patchOf = (changes: Partial<FieldValues>) =>
    draftPatch({ ...draft, values: { ...draft.values, ...changes } });
  assert.deepEqual(patchOf({ proxy: proxy(" "), prefix: "", excluded: [] }), {
    proxy_url: null,
    prefix: null,
    excluded_models: null,
  });
  const added = [{ row: 1, name: " X-New ", value: " 1 " }];
  assert.deepEqual(patchOf({ headers: { "X-Old": "" }, added }), {
    headers: { "X-Old": "", "X-New": "1" },
  });
});

test("a proxy with a stored password is sent only when it is changed, whole or as null", () => {
  for (const proxy_url of ["http://u:$secret@h:1", "$secret"]) {
    const draft = draftOf(account({ name: "a.json" }), ownOf({ ...none, proxy_url }));
    const patchOf = (typed: FieldValues["proxy"]) =>
      draftPatch({ ...draft, values: { ...draft.values, proxy: typed } });
    assert.deepEqual(patchOf(draft.values.proxy), {});
    assert.deepEqual(patchOf(proxy("")), { proxy_url: null });
    assert.deepEqual(patchOf(proxy("direct")), { proxy_url: "direct" });
    assert.deepEqual(patchOf(proxy("http://h:2", "u", "p@:")), {
      proxy_url: "http://u:p%40%3A@h:2",
    });
  }
});

test("what cannot be sent names its field", () => {
  const own = ownOf({ ...none, proxy_url: "http://u:$secret@h:1" });
  const draft = draftOf(account({ name: "a.json" }), own);
  const fieldOf = (changes: Partial<FieldValues>) =>
    invalidField({ ...draft, values: { ...draft.values, ...changes } });
  assert.equal(fieldOf({}), undefined);
  assert.equal(fieldOf({ proxy: proxy("nowhere") }), "proxy");
  assert.equal(fieldOf({ proxy: { ...own.proxy, address: "http://h:2" } }), "proxy");
  assert.equal(fieldOf({ proxy: proxy("direct") }), undefined);
  assert.equal(fieldOf({ added: [{ row: 1, name: "X-A", value: "" }] }), "headers");
  assert.equal(fieldOf({ added: [{ row: 1, name: "", value: "" }] }), undefined);
});

test("a refusal stands at the field, and the header, that its pointer names", () => {
  const { values } = draftOf(account({ name: "a.json" }), ownOf(stored));
  const added = [{ row: 1, name: " X-A/b ", value: "1" }];
  const sent = { ...values, added };
  const at = (pointer?: string, now = sent) => refusalAt(pointer, "no", sent, now);
  assert.deepEqual(at("/proxy_url"), { field: "proxy", message: "no" });
  assert.deepEqual(at("/headers/x-a~1b"), { field: "headers", header: "X-A/b", message: "no" });
  // One that was not sent: every header sent says it.
  assert.deepEqual(at("/headers"), { field: "headers", header: undefined, message: "no" });
  // Its row was removed since, so no field can say it.
  const other = [{ row: 2, name: "X-Other", value: "1" }];
  assert.equal(at("/headers/x-a~1b", { ...values, added: other }), undefined);
  assert.equal(at("/headers", { ...values, added: [] }), undefined);
  assert.equal(at("/note"), undefined);
  assert.equal(at(), undefined);
});

test("settings read after the form opened fill it, and what was typed stays", () => {
  const a = account({ name: "a.json" });
  const opened = draftOf(a);
  const typed = { ...opened, values: { ...opened.values, note: "mine" } };
  const read = redraft(typed, a, undefined, ownOf(stored));
  assert.deepEqual(draftPatch(read), { note: "mine" });
  assert.equal(read.values.prefix, "team");
  // Saved: the header rows that went out are gone, and one added since stays.
  const sent = { row: 1, name: "X-New", value: "1" };
  const since = { row: 2, name: "X-Later", value: "2" };
  const before = { ...read.values, headers: { "X-Old": "" }, added: [sent] };
  const now = { ...read, values: { ...before, added: [sent, since] } };
  const headers = { "X-Team": "$secret", "X-New": "$secret" };
  const after = redraft(now, a, before, ownOf({ ...none, headers }));
  assert.deepEqual(draftPatch(after), { headers: { "X-Later": "2" } });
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
  assert.deepEqual(again, { ...draftOf(now), values: { ...draftOf(now).values, note: "mine" } });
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
