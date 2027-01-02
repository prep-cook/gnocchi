import assert from "node:assert/strict";
import { test } from "node:test";
import { dynamicKeys, hinted, jsonSections } from "../../i18n/config.ts";
import { absent } from "../../lib/configPath.ts";
import {
  cards,
  changes,
  draftAfterFailure,
  editDraft,
  diffText,
  groupOf,
  groups,
  isValid,
  locksOut,
  missingFiles,
  refusedSetting,
  removesHost,
  settingId,
  settings,
  settingsOf,
  shown,
} from "./settings.ts";

const setting = (path: string) => settings.find((s) => s.path === path)!;

test("shown takes the draft, then the stored value, then the server default", () => {
  const port = setting("server/port");
  assert.equal(shown({}, port, {}), 8317);
  assert.equal(shown({ server: { port: 9000 } }, port, {}), 9000);
  assert.equal(shown({ server: { port: 9000 } }, port, { "server/port": 9001 }), 9001);
});

test("changes skips a value drafted back to the saved one or to the default of an unset key", () => {
  const config = { server: { port: 9000 } };
  assert.deepEqual(changes(config, { "server/port": 9000, "routing/session-affinity": true }), []);
  const [change] = changes(config, { "server/port": 9001 });
  assert.equal(change?.before, 9000);
  assert.equal(change?.after, 9001);
});

test("an unset key shows what the server does, and another choice than that is stored", () => {
  for (const [path, unset, other] of [
    ["routing/strategy", "random", "soonest-reset"],
    ["routing/session-affinity", true, false],
    ["server/port", 8317, 0],
    ["oauth/auto-quota", true, false],
  ] as const) {
    assert.equal(shown({}, setting(path), {}), unset, path);
    const chosen = editDraft({}, {}, path, other);
    assert.deepEqual(changes({}, chosen.values, chosen.baseline), [
      { setting: setting(path), before: absent, after: other },
    ]);
    const back = editDraft({}, chosen.values, path, unset, chosen.baseline);
    assert.deepEqual(back, { values: {}, baseline: {} });
  }
  // From a stored value, choosing what an unset key means is a change like any other.
  const stored = { routing: { strategy: "fill-first" } };
  assert.equal(changes(stored, { "routing/strategy": "random" })[0]?.after, "random");
});

test("a refusal is about the setting its keys lead to, else about the only one changed", () => {
  const one = changes({}, { "management/allowed-hosts": ["a b/c"] });
  const two = changes({}, { "management/allowed-hosts": ["a b/c"], "server/port": 9001 });
  const named = (keys: string[] | undefined, list: typeof one) => refusedSetting(keys, list)?.path;
  assert.equal(named(["management", "allowed-hosts", "0"], two), "management/allowed-hosts");
  assert.equal(named(["server", "tls", "key"], one), "server/tls/key");
  assert.equal(named(undefined, one), "management/allowed-hosts");
  assert.equal(named(undefined, two), undefined);
  // What is refused has no row here, so the changed setting is not to blame.
  assert.equal(named(["provider", "a", "proxy-url"], one), undefined);
});

test("diffText writes dotted keys and marks an unset key", () => {
  const list = changes({ server: { port: 9000 } }, { "server/port": 9001, "server/host": "::" });
  assert.equal(
    diffText(list, "(unset)"),
    '-server.host: (unset)\n+server.host: "::"\n-server.port: 9000\n+server.port: 9001',
  );
});

test("a duration must be one the server accepts", () => {
  const ttl = setting("routing/session-affinity-ttl");
  assert.equal(isValid(ttl, "1h30m"), true);
  assert.equal(isValid(ttl, "90"), false);
});

test("a duration is within what the server keeps", () => {
  const ttl = setting("routing/session-affinity-ttl");
  for (const right of ["1s", "1000ms", "0.5h", "2562047h", "2562047h47m16s"])
    assert.equal(isValid(ttl, right), true, right);
  // Past 63 bits of nanoseconds the server uses 1h; under a second it uses 1s, and for 0 also 1h.
  for (const wrong of ["3000000h", "2562048h", "2562047h48m", "0s", "999ms"])
    assert.equal(isValid(ttl, wrong), false, wrong);
});

test("a number must be whole and in range, and nothing swaps it for one that is", () => {
  const port = setting("server/port");
  for (const wrong of [-1, 65_536, 1.5, NaN, null]) assert.equal(isValid(port, wrong), false);
  // 0 lets the system pick a free port.
  for (const right of [0, 8317]) assert.equal(isValid(port, right), true);
  const [change] = changes({ server: { port: 9000 } }, { "server/port": 99_999 });
  assert.equal(change.after, 99_999);
});

test("a proxy address must be one the server can use", () => {
  const proxy = setting("requests/proxy-url");
  for (const right of [
    "",
    "direct",
    "none",
    "http://p:1",
    "https://p",
    "socks5://p",
    "socks5h://p",
  ])
    assert.equal(isValid(proxy, right), true, right);
  // The last has a password that the server keeps for another address.
  for (const wrong of ["p:1", "ftp://p", "socks5://", "hello", "http://u:$secret@p"])
    assert.equal(isValid(proxy, wrong), false, wrong);
});

test("the review shows dots for the password typed into a proxy", () => {
  const stored = { requests: { "proxy-url": "http://u:$secret@p:1" } };
  const list = changes(stored, { "requests/proxy-url": "http://u:typed%40@p:2" });
  assert.equal(
    diffText(list, "(unset)"),
    '-requests.proxy-url: "http://u:$secret@p:1"\n+requests.proxy-url: "http://u:•••@p:2"',
  );
});

test("after a refused write the draft keeps the typed value over the server's new one", () => {
  const typed = editDraft({ server: { port: 9000 } }, {}, "server/port", 9100);
  const now = { server: { port: 9500 } };
  const [stale] = changes(now, typed.values, typed.baseline);
  assert.equal(stale.before, 9000);
  assert.equal(draftAfterFailure(false, now, typed), typed);
  const rebased = draftAfterFailure(true, now, typed);
  const [change] = changes(now, rebased.values, rebased.baseline);
  assert.deepEqual([change.before, change.after], [9500, 9100]);
  assert.equal(diffText([change], "(unset)"), "-server.port: 9500\n+server.port: 9100");
  // The other writer chose the same value: nothing is left to save.
  const same = draftAfterFailure(true, { server: { port: 9100 } }, typed);
  assert.deepEqual(same, { values: {}, baseline: {} });
});

test("a setting put back is out of the draft, so a refused write does not bring it back", () => {
  const before = { server: { port: 9000 }, routing: { retry: { "request-retry": 1 } } };
  const port = editDraft(before, {}, "server/port", 9100);
  const back = editDraft(before, port.values, "server/port", 9000, port.baseline);
  const retry = editDraft(before, back.values, "routing/retry/request-retry", 3, back.baseline);
  assert.deepEqual(Object.keys(retry.values), ["routing/retry/request-retry"]);
  const now = { server: { port: 9500 }, routing: { retry: { "request-retry": 2 } } };
  const rebased = draftAfterFailure(true, now, retry);
  assert.deepEqual(
    changes(now, rebased.values, rebased.baseline).map((c) => [c.setting.path, c.before, c.after]),
    [["routing/retry/request-retry", 2, 3]],
  );
});

test("the passkey address may be empty, and is refused as anything but an origin", () => {
  const origin = setting("management/passkey-origin");
  for (const right of ["", "https://router.example"]) assert.equal(isValid(origin, right), true);
  for (const wrong of ["router.example", "https://10.0.0.2"])
    assert.equal(isValid(origin, wrong), false, wrong);
});

test("every card, setting and unit has its names in the catalog", () => {
  const listed = new Set(dynamicKeys);
  const wanted = [
    ...Object.values(cards).flatMap((c) => c.map((id) => `config.card.${id}`)),
    ...jsonSections.map((id) => `config.json.${id}`),
    ...settings.map((s) => `config.label.${settingId(s)}`),
    ...hinted.map((id) => `config.hint.${id}`),
    ...settings.flatMap((s) => (s.kind === "number" && s.units ? [`config.unit.${s.units}`] : [])),
  ];
  assert.deepEqual(
    wanted.filter((key) => !listed.has(key)),
    [],
  );
});

test("every hint belongs to a setting", () => {
  const ids = new Set<string>(settings.map(settingId));
  assert.deepEqual(
    hinted.filter((id) => !ids.has(id)),
    [],
  );
});

test("draft baseline survives a refetch and subsequent edits", () => {
  const path = "server/port";
  const first = editDraft({ server: { port: 0 } }, {}, path, 2);
  const next = editDraft({ server: { port: 4 } }, first.values, path, 3, first.baseline);
  assert.equal(changes({ server: { port: 4 } }, next.values, next.baseline)[0]?.before, 0);
});

test("each field keeps the value from its own first edit", () => {
  const first = editDraft({ server: { port: 9000, host: "a" } }, {}, "server/port", 9001);
  const latest = { server: { port: 9002, host: "b" } };
  const second = editDraft(latest, first.values, "server/host", "c", first.baseline);
  const pending = changes(latest, second.values, second.baseline);
  assert.equal(pending.find((c) => c.setting.path === "server/port")?.before, 9000);
  assert.equal(pending.find((c) => c.setting.path === "server/host")?.before, "b");
});

test("pending changes retain absent and stored baselines together after a refetch", () => {
  const original = { server: { port: 9000 } };
  const first = editDraft(original, {}, "server/host", "localhost");
  const second = editDraft(original, first.values, "server/port", 9001, first.baseline);
  const pending = changes(
    { server: { host: "other", port: 9002 } },
    second.values,
    second.baseline,
  );
  assert.equal(pending.length, 2);
  assert.equal(pending.find((change) => change.setting.path === "server/host")?.before, absent);
  assert.equal(pending.find((change) => change.setting.path === "server/port")?.before, 9000);
});

test("the allowed hosts list reads as stored and writes what was typed", () => {
  const hosts = setting("management/allowed-hosts");
  assert.equal(hosts.kind, "list");
  assert.equal(hosts.restart, undefined);
  assert.deepEqual(shown({}, hosts, {}), []);
  const config = { management: { "allowed-hosts": ["panel.example"] } };
  assert.deepEqual(shown(config, hosts, {}), ["panel.example"]);
  const after = ["panel.example", "desk.example:3000"];
  const [change] = changes(config, { [hosts.path]: after });
  assert.deepEqual(change?.before, ["panel.example"]);
  assert.deepEqual(change?.after, after);
});

test("saving a list without the name the dashboard is open under locks this browser out", () => {
  const config = { management: { "allowed-hosts": ["panel.example"] } };
  const after = (list: string[]) => changes(config, { "management/allowed-hosts": list });
  assert.equal(locksOut(after([]), "panel.example"), true);
  assert.equal(locksOut(after(["other.example"]), "panel.example:8317"), true);
  assert.equal(locksOut(after(["panel.example:9000"]), "panel.example:8317"), true);
  // Covered: any port, the exact port, a default port the browser left out, another case.
  assert.equal(locksOut(after(["Panel.Example", "x"]), "panel.example:8317"), false);
  assert.equal(locksOut(after(["panel.example:8317"]), "panel.example:8317"), false);
  assert.equal(locksOut(after(["panel.example:443"]), "panel.example"), false);
  for (const host of ["127.0.0.1:8317", "192.168.1.2", "[::1]:8317", "localhost:8317"])
    assert.equal(locksOut(after([]), host), false, host);
  // Another setting's change says nothing about the list.
  assert.equal(locksOut(changes(config, { "server/port": 9001 }), "panel.example"), false);
});

test("HTTPS switched on needs its certificate and its key", () => {
  const missing = (tls: object, draft: Record<string, unknown> = {}) =>
    missingFiles({ server: { tls } }, draft).map((s) => s.path);
  const [enable, cert, key] = ["server/tls/enable", "server/tls/cert", "server/tls/key"];
  assert.deepEqual(missing({}, { [enable]: true }), [cert, key]);
  assert.deepEqual(missing({ cert: "/c.pem" }, { [enable]: true, [key]: " " }), [key]);
  assert.deepEqual(missing({ enable: true, cert: "/c", key: "/k" }, { [cert]: "" }), [cert]);
  assert.deepEqual(missing({ cert: "/c" }, { [enable]: true, [key]: "/k" }), []);
  assert.deepEqual(missing({}), []);
  assert.deepEqual(missing({ enable: true }, { [enable]: false }), []);
});

test("a name taken off the allowed hosts is one that a reverse proxy may send", () => {
  const hosts = ["panel.example", "cooker.internal"];
  const config = { management: { "allowed-hosts": hosts } };
  const after = (list: string[]) => changes(config, { "management/allowed-hosts": list });
  assert.equal(removesHost(after(["panel.example"])), true);
  assert.equal(locksOut(after(["panel.example"]), "panel.example"), false);
  assert.equal(removesHost(after(["Cooker.internal", "panel.example", "new.example"])), false);
  assert.equal(removesHost(changes({}, { "management/allowed-hosts": ["panel.example"] })), false);
  assert.equal(removesHost(changes(config, { "server/port": 9001 })), false);
});

test("every setting stands on one card, and every card has some", () => {
  const listed = groups.flatMap((g) => cards[g].flatMap((c) => settingsOf(c)));
  assert.deepEqual(listed.map((s) => s.path).sort(), settings.map((s) => s.path).sort());
  for (const g of groups) for (const c of cards[g]) assert.ok(settingsOf(c).length, c);
  assert.equal(groupOf(setting("server/trusted-proxies")), "network");
});
