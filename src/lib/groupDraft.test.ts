import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyDraft,
  asksModels,
  draftErrors,
  draftOf,
  hiddenFields,
  isHttpUrl,
  modelText,
  newGroup,
  newKeyDraft,
  parseModels,
  rebaseDraft,
} from "./groupDraft.ts";

const stored = () => ({
  "@id": "provider-a",
  name: "relay",
  "base-url": "https://a.example/v1",
  priority: 5,
  models: [{ name: "m1", alias: "one", "thinking-budget": 4 }, { name: "m2" }],
  keys: [
    { "@id": "k1", "api-key": "$secret", weight: 3, "proxy-url": "direct" },
    { "@id": "k2", "api-key": "$secret" },
  ],
});

test("an untouched form writes the group back as it is stored", () => {
  const group = stored();
  const draft = draftOf(group);
  assert.deepEqual(applyDraft(group, draft, draft), group);
  assert.deepEqual(draftErrors(draft, true, group), {});
});

test("an edit changes only its field, and keeps the fields the form does not show", () => {
  const group = stored();
  const was = draftOf(group);
  const next = applyDraft(group, was, {
    ...was,
    name: "relay 2",
    prefix: "team",
    models: "m1 = uno\nm3",
    keys: [{ ...was.keys[0], secret: "sk-new", weight: "" }, newKeyDraft()].map((k) =>
      k.id ? k : { secret: "sk-added", weight: "2" },
    ),
  });
  assert.deepEqual(next, {
    "@id": "provider-a",
    name: "relay 2",
    prefix: "team",
    "base-url": "https://a.example/v1",
    priority: 5,
    models: [{ name: "m1", alias: "uno", "thinking-budget": 4 }, { name: "m3" }],
    keys: [
      { "@id": "k1", "api-key": "sk-new", "proxy-url": "direct" },
      { "api-key": "sk-added", weight: 2 },
    ],
  });
});

test("a key someone else added while the form was open stays", () => {
  const was = draftOf(stored());
  const now = stored();
  now.keys.push({ "@id": "k3", "api-key": "$secret" });
  const next = applyDraft(now, was, { ...was, name: "x" });
  assert.deepEqual(
    next.keys?.map((k) => k["@id"]),
    ["k1", "k2", "k3"],
  );
});

test("a new base URL asks for every kept key again, as the server does", () => {
  const group = stored();
  const draft = { ...draftOf(group), baseUrl: "https://b.example/v1" };
  assert.deepEqual(draftErrors(draft, true, group).keys, [
    { secret: "resend" },
    { secret: "resend" },
  ]);
  const resent = { ...draft, keys: [{ ...draft.keys[0], secret: "sk-new" }] };
  assert.deepEqual(draftErrors(resent, true, group), {});
});

test("a key typed for one URL is never saved for another", () => {
  const from = { ...stored(), keys: [{ "@id": "k1", "api-key": "$secret", auth_index: "a" }] };
  const was = draftOf(from);
  const typed = { ...was, name: "mine", keys: [{ ...was.keys[0], secret: "sk-for-a" }] };
  const to = { ...from, "base-url": "https://b.example/v1" };
  const draft = rebaseDraft(from, to, { ...typed, keys: [...typed.keys, newKeyDraft()] });
  assert.deepEqual([draft.name, draft.baseUrl], ["mine", "https://b.example/v1"]);
  assert.deepEqual(draftErrors(draft, true, to).keys, [
    { secret: "resend" },
    { secret: "required" },
  ]);
  assert.equal(JSON.stringify(applyDraft(to, draftOf(to), draft)).includes("sk-for-a"), false);
  // The group changed, its URL did not: what was typed stays.
  const same = rebaseDraft(from, { ...from, name: "theirs", prefix: "p" }, typed);
  assert.deepEqual([same.name, same.prefix, same.keys[0].secret], ["mine", "p", "sk-for-a"]);
});

test("a key removed in the form comes back when it was exchanged meanwhile", () => {
  const group = (first: string) => ({
    keys: [
      { "@id": "k1", "api-key": "$secret", auth_index: first },
      { "@id": "k2", "api-key": "$secret", auth_index: "b" },
    ],
  });
  const draft = draftOf(group("a"));
  const ids = (to: string) =>
    rebaseDraft(
      group("a"),
      { ...group(to), name: "x" },
      { ...draft, keys: [draft.keys[1]] },
    ).keys.map(({ id }) => id);
  assert.deepEqual(ids("a"), ["k2"]);
  assert.deepEqual(ids("changed"), ["k1", "k2"]);
});

test("a new base URL asks for the hidden headers too, and sends what was typed", () => {
  const group = {
    ...stored(),
    headers: { Authorization: "$secret" },
    keys: [{ "@id": "k1", "api-key": "$secret", headers: { "X-Org": "$secret" } }],
  };
  const was = draftOf(group);
  assert.deepEqual(hiddenFields(was, group), []);
  const moved = {
    ...was,
    baseUrl: "https://b.example/v1",
    keys: [{ ...was.keys[0], secret: "sk-new" }],
  };
  assert.deepEqual(hiddenFields(moved, group), [
    { path: "/keys/k1/headers/X-Org", name: "X-Org", key: 0 },
    { path: "/headers/Authorization", name: "Authorization", key: undefined },
  ]);
  const paths = ["/keys/k1/headers/X-Org", "/headers/Authorization"];
  assert.deepEqual(draftErrors(moved, true, group), { hidden: paths });
  const hidden = { [paths[0]]: "org", [paths[1]]: "Bearer b" };
  assert.deepEqual(draftErrors({ ...moved, hidden }, true, group), {});
  const next = applyDraft(group, was, { ...moved, hidden });
  assert.deepEqual(next.headers, { Authorization: "Bearer b" });
  assert.deepEqual(next.keys?.[0], {
    "@id": "k1",
    "api-key": "sk-new",
    headers: { "X-Org": "org" },
  });
});

test("a stored header named like the key is asked for too", () => {
  const group = { ...stored(), headers: { "api-key": "$secret" } };
  const moved = { ...draftOf(group), baseUrl: "https://b.example/v1" };
  assert.deepEqual(
    hiddenFields(moved, group).map(({ path }) => path),
    ["/headers/api-key"],
  );
});

const proxied = () => ({
  ...stored(),
  "proxy-url": "http://u:$secret@proxy.example:1",
  headers: { Authorization: "$secret" },
  keys: [{ "@id": "k1", "api-key": "$secret", "proxy-url": "http://k:$secret@own.example:1" }],
});

test("a group's masked proxy stays as it is stored while the form leaves it alone", () => {
  const group = proxied();
  const was = draftOf(group);
  assert.deepEqual(draftErrors(was, true, group), {});
  assert.deepEqual(applyDraft(group, was, { ...was, name: "relay 2" }), {
    ...group,
    name: "relay 2",
  });
});

test("another proxy asks for the keys and the hidden values again, as the server does", () => {
  const group = proxied();
  const was = draftOf(group);
  const address = "http://other.example:1";
  const moved = { ...was, proxy: { address, user: "u", password: "$secret" } };
  const paths = ["/headers/Authorization", "/keys/k1/proxy-url"];
  const errors = draftErrors(moved, true, group);
  assert.deepEqual([errors.proxy, errors.keys], [true, [{ secret: "resend" }]]);
  assert.deepEqual([...(errors.hidden ?? [])].sort(), paths);
  const typed = {
    ...moved,
    proxy: { address, user: "u", password: "p#1" },
    keys: [{ ...was.keys[0], secret: "sk-new" }],
    hidden: { [paths[0]]: "Bearer b", [paths[1]]: "direct" },
  };
  assert.deepEqual(draftErrors(typed, true, group), {});
  const next = applyDraft(group, was, typed);
  assert.equal(next["proxy-url"], "http://u:p%231@other.example:1");
  assert.equal(JSON.stringify(next).includes("$secret"), false);
});

test("a new base URL asks for the proxy's password again", () => {
  const group = proxied();
  const draft = { ...draftOf(group), baseUrl: "https://b.example/v1" };
  assert.equal(draftErrors(draft, true, group).proxy, true);
  const typed = { ...draft, proxy: { ...draftOf(group).proxy!, password: "p" } };
  assert.equal(draftErrors(typed, true, group).proxy, undefined);
});

test("an OpenAI-compatible group needs its endpoint and at least one model", () => {
  const draft = { name: "n", baseUrl: "", prefix: "", models: "", keys: [newKeyDraft()] };
  const filled = { ...draft, keys: [{ secret: "k", weight: "" }] };
  assert.deepEqual(draftErrors(filled, false), {});
  assert.deepEqual(draftErrors(filled, true), { baseUrl: "required", models: "required" });
  assert.deepEqual(draftErrors({ ...filled, baseUrl: "nope" }, false), { baseUrl: "invalid" });
  assert.deepEqual(draftErrors({ ...draft, name: " " }, false), {
    name: true,
    keys: [{ secret: "required" }],
  });
});

test("the models are asked for at another host or path than the provider's own", () => {
  for (const own of ["", "api", "https://api.anthropic.com", " https://API.anthropic.com// "])
    assert.equal(asksModels("claude", own), false, own);
  for (const other of ["https://api.anthropic.com/v2", "https://api.deepseek.com/anthropic"])
    assert.equal(asksModels("claude", other), true, other);
  assert.equal(asksModels("codex", "https://api.openai.com/v1/"), false);
  // Such a provider has no address of its own.
  assert.equal(asksModels("openai-compatibility", ""), true);
});

test("an address the server masks is kept while the form leaves it alone", () => {
  const group = { ...stored(), "base-url": "$secret" };
  const was = draftOf(group);
  const renamed = { ...was, name: "relay 2" };
  assert.deepEqual(draftErrors(renamed, true, group), {});
  assert.equal(applyDraft(group, was, renamed)["base-url"], "$secret");
  assert.equal(draftErrors({ ...was, baseUrl: "$secret2" }, true, group).baseUrl, "invalid");
  assert.equal(draftErrors({ ...was, baseUrl: "$secret" }, true, stored()).baseUrl, "invalid");
});

test("a key with spaces and a weight out of range are errors at their field", () => {
  const draft = (secret: string, weight: string) => ({
    name: "n",
    baseUrl: "",
    prefix: "",
    models: "",
    keys: [{ secret, weight }],
  });
  assert.deepEqual(draftErrors(draft("a b", ""), false).keys, [{ secret: "spaces" }]);
  assert.deepEqual(draftErrors(draft("$secret", ""), false).keys, [{ secret: "required" }]);
  for (const weight of ["-1", "1.5", "x", "1000001"])
    assert.deepEqual(draftErrors(draft("k", weight), false).keys, [{ weight: true }], weight);
  assert.deepEqual(draftErrors(draft("k", "0"), false), {});
});

test("a new key keeps its own row when one before it is removed or the group is read again", () => {
  const group = stored();
  const [first, second] = [newKeyDraft(), newKeyDraft()];
  assert.notEqual(first.row, second.row);
  const left = { ...draftOf(group), keys: [...draftOf(group).keys, { ...second, secret: "k" }] };
  assert.equal(rebaseDraft(group, stored(), left).keys.at(-1)?.row, second.row);
  assert.deepEqual(applyDraft(group, draftOf(group), left).keys?.at(-1), { "api-key": "k" });
});

test("models are one per line, with an optional name of their own", () => {
  assert.deepEqual(parseModels("a\n\n b = c \nd=d"), [
    { name: "a" },
    { name: "b", alias: "c" },
    { name: "d" },
  ]);
  for (const wrong of ["a b", "a = b = c", "= b", "a ="]) assert.equal(parseModels(wrong), null);
  assert.equal(modelText({ name: "m", alias: "x" }), "m = x");
  assert.equal(modelText({ name: "m", alias: "m" }), "m");
});

test("a new group holds only what was typed", () => {
  const draft = { name: "n", baseUrl: "", prefix: "", models: "", keys: [newKeyDraft()] };
  const keys = [{ secret: " k ", weight: "" }];
  assert.deepEqual(newGroup({ ...draft, keys }), { name: "n", keys: [{ "api-key": "k" }] });
  assert.deepEqual(newGroup({ ...draft, keys, baseUrl: "https://x/v1", models: "m" }), {
    name: "n",
    "base-url": "https://x/v1",
    models: [{ name: "m" }],
    keys: [{ "api-key": "k" }],
  });
});

test("isHttpUrl accepts http and https addresses only", () => {
  assert.equal(isHttpUrl("https://api.example.com/v1"), true);
  assert.equal(isHttpUrl("http://localhost:8080"), true);
  for (const wrong of ["ftp://example.com", "example.com", "https://"])
    assert.equal(isHttpUrl(wrong), false, wrong);
});
