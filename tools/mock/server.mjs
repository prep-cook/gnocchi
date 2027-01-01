#!/usr/bin/env node
// Mock Management and admin config APIs. Zero dependencies, deterministic for a seed.
//
//   node server.mjs [--port 0] [--accounts 1000] [--seed 1] [--key mock] [--release v0.0.0-mock]
//                   [--scenario cases] [--no-key-usage] [--no-passkeys]
//
// --release none answers the release check as the server does for a repository with no release yet.
// --scenario cases serves the 43 hand-written accounts of scenario.mjs in place of generated ones,
// which do not change by themselves, and its key groups: every state the pages draw is on screen at once.
// --no-key-usage makes the provider-key usage fail, so what the key groups do is unknown.
// --no-passkeys leaves management.passkey-origin empty; otherwise it becomes the address of the first
// request that names a host, so passkeys work at http://localhost:<port> and not at an IP address.
//
// Response shapes follow cooker's management handlers. State lives in memory: write routes
// answer like the real server and change what the next read returns. GET /credentials changes about
// 5% of the accounts per call (request counts, last-used bucket) so the dashboard sees live traffic;
// every other account serialises to identical bytes. Unknown routes answer an empty 404.
// GET /v1/models answers a client key from access.api-keys as the proxy does, for the Use page's test,
// and anyone while there is none. GET /v1/key/usage tells such a key where it stands, also one that
// is off or expired; access.show-account-quota adds made-up account quota. Ten wrong
// keys in a minute hold the address off with 429, as the server does.
import http from "node:http";
import { readFileSync } from "node:fs";
import { parseArgs, isDeepStrictEqual } from "node:util";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { addPasskeyRoutes } from "./passkeys.mjs";
import { generatedSettings, maskedProxy, resolvedProxy, settingsOf, writeSettings } from "./accountSettings.mjs";
import { modelsOf, testAccount } from "./accountTest.mjs";
import { claudeAnswer } from "./claudeUsage.mjs";
import { checkClientKey, clientKeyUsage, createRefusals, dropCounts, keyUsage, refusalOf } from "./clientKeys.mjs";
import { codexAnswer } from "./codexCredits.mjs";
import { usageCosts } from "./costs.mjs";
import { modelPrices, priceList, priceProblem } from "./prices.mjs";
import { quotaFailure, readQuota, readsQuota, reportAtStart } from "./reportedQuota.mjs";
import {
  scenarioAccounts,
  scenarioClientKeys,
  scenarioKeyGroups,
  scenarioKeyTraffic,
  scenarioKeyWaits,
} from "./scenario.mjs";

const { values: opt } = parseArgs({
  options: {
    port: { type: "string", default: "0" },
    host: { type: "string", default: "127.0.0.1" },
    accounts: { type: "string", default: "1000" },
    seed: { type: "string", default: "1" },
    key: { type: "string", default: "mock" },
    churn: { type: "string", default: "0.05" },
    quiet: { type: "boolean", default: false },
    release: { type: "string", default: "v0.0.0-mock" },
    scenario: { type: "string", default: "" },
    "no-key-usage": { type: "boolean", default: false },
    "no-passkeys": { type: "boolean", default: false },
    keyless: { type: "boolean", default: false },
    // One dashboard token for every session, for the demo: its tabs share it in localStorage.
    token: { type: "string" },
    version: { type: "string", default: "cooker-mock" },
  },
});
if (!["", "cases"].includes(opt.scenario)) throw new Error(`unknown --scenario ${opt.scenario}`);
const IS_CASES = opt.scenario === "cases";
const N = IS_CASES ? 0 : Math.max(0, Number(opt.accounts));
const CHURN = IS_CASES ? 0 : Number(opt.churn);
const KEY = opt.key;
const VERSION = opt.version;
const EXPOSED_HEADERS = "X-Ck-Trace-Id, X-Ck-Version, X-Ck-Commit, X-Ck-Build-Date, X-SERVER-VERSION, X-SERVER-BUILD-DATE, Location, Retry-After, ETag, X-Request-Id, OpenAI-Request-Id";
// The version of /admin/v0, as the server's committed document names it.
const API_VERSION = JSON.parse(readFileSync(new URL("../../contract/openapi.json", import.meta.url), "utf8")).info.version;
// Three days before start, so the dashboard shows a past build in every time zone.
const BUILD_DATE = new Date(Date.now() - 3 * 86_400_000).toISOString();
const BUCKET_MS = 600_000;

// ---------------------------------------------------------------------------------------------
// Deterministic PRNG (mulberry32). All generation and churn draw from it, in request order.
function prng(seed) {
  let a = Number(seed) >>> 0 || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return next;
}
const rand = prng(opt.seed);
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = (list) => list[Math.floor(rand() * list.length)];
const hex = (n) => Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(rand() * 16)]).join("");
const chance = (p) => rand() < p;

const startedAt = Date.now();
const iso = (t) => new Date(t).toISOString();

// ---------------------------------------------------------------------------------------------
// Accounts
const PROVIDERS = [
  ["claude", 0.28, "Claude"],
  ["codex", 0.26, "Codex"],
  ["gemini", 0.12, "Gemini"],
  ["kimi", 0.1, "Kimi"],
  ["antigravity", 0.1, "Antigravity"],
  ["xai", 0.07, "xAI"],
  ["devin", 0.04, "Devin"],
  ["vertex", 0.03, "Vertex"],
];
const FIRST = ["ada", "bo", "cyra", "dai", "eli", "fen", "gus", "hana", "ivo", "jun", "kai", "lia", "mo", "nia", "oz", "pia", "quin", "rex", "sol", "tai", "uma", "vik", "wen", "xin", "yu", "zed"];
const LAST = ["stone", "river", "field", "brook", "hill", "wood", "lake", "ridge", "vale", "marsh", "crest", "glen"];
const MODELS = {
  claude: ["claude-sonnet-4-5", "claude-opus-4-1", "claude-haiku-4-5"],
  codex: ["gpt-5-codex", "gpt-5", "gpt-5-mini"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash"],
  kimi: ["kimi-k2", "kimi-k2-thinking"],
  "kimi-ai": ["kimi-k2", "kimi-k2-thinking"],
  antigravity: ["gemini-3-pro-high", "claude-sonnet-4-5-thinking"],
  xai: ["grok-4", "grok-code-fast-1"],
  devin: ["devin-swe-1"],
  copilot: ["copilot/gpt-5-mini", "copilot/claude-sonnet-4.5"],
  vertex: ["gemini-2.5-pro"],
  meta: ["muse-spark"],
  aistudio: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.5-flash-lite"],
};

/** Server-relative bucket clock: bucket 0 starts at the 10-minute boundary before server start. */
const bucketOrigin = Math.floor(startedAt / BUCKET_MS) * BUCKET_MS;
let bucketIndex = 0;
const bucketStart = (back) => iso(bucketOrigin + (bucketIndex - back) * BUCKET_MS);

function weighted() {
  let r = rand();
  for (const p of PROVIDERS) if ((r -= p[1]) < 0) return p[0];
  return PROVIDERS[0][0];
}

function makeAccount(i) {
  const provider = weighted();
  const email = `${pick(FIRST)}.${pick(LAST)}${i}@example.invalid`;
  const name = `${provider}-${email}.json`;
  const a = {
    id: name,
    auth_index: hex(16),
    name,
    provider,
    label: "",
    status: "active",
    status_message: "",
    disabled: false,
    unavailable: false,
    runtime_only: false,
    source: "file",
    size: int(1800, 3600),
    // Not serialised: counts per ten-minute bucket, oldest first.
    _b: Array.from({ length: 20 }, () => [0, 0]),
    success: 0,
    failed: 0,
    quota: { signals: {} },
    email,
    account_type: "oauth",
    account: email,
    updated_at: iso(startedAt - int(1, 300) * 3_600_000),
    last_refresh: iso(startedAt - int(1, 48) * 3_600_000),
    path: `/var/lib/cooker/auth/${name}`,
    document_hash: createHash("sha256").update(name).digest("hex"),
    cooldowns: [],
    verification_url: null,
  };
  if (provider === "codex") {
    a.id_token = { chatgpt_account_id: `${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}`, plan_type: pick(["plus", "plus", "pro", "team"]) };
  }
  if (provider === "vertex") a.project_id = `mock-project-${int(1, 40)}`;
  if (chance(0.1)) a.priority = int(1, 10);
  if (chance(0.1)) a.note = pick(["shared", "team seat", "personal", "backup", "do not rotate"]);
  if (chance(0.05)) a.weight = int(1, 5);
  if (chance(0.03)) a.request_retry = int(0, 4);
  a._own = generatedSettings(i);

  // Traffic: about half the accounts served something in the last 200 minutes.
  if (chance(0.55)) {
    const level = int(1, 40);
    for (const b of a._b) {
      if (!chance(0.6)) continue;
      b[0] = int(0, level);
      b[1] = chance(0.12) ? int(1, 3) : 0;
    }
  }
  if (chance(0.15)) a._b[19][0] += int(1, 6);
  const sums = a._b.reduce((s, b) => [s[0] + b[0], s[1] + b[1]], [0, 0]);
  a.success = sums[0] + int(0, 5000);
  a.failed = sums[1] + int(0, 80);

  // State: disabled, cooling, signed out, model-scope cooldown, or ready.
  const r = rand();
  if (r < 0.05) {
    a.disabled = true;
    a.status = "disabled";
    if (chance(0.5)) a.status_message = "disabled via management API";
  } else if (r < 0.1) {
    const at = startedAt + int(1, 6) * 3_600_000;
    const cd = { scope: "credential", reason: pick(["quota", "transient_error"]), retry_at: iso(at), remaining_seconds: Math.round((at - startedAt) / 1000) };
    if (cd.reason === "quota") (cd.backoff_level = int(0, 3)), (cd.http_status = 429);
    else cd.http_status = pick([500, 502, 503]);
    if ((provider === "claude" || provider === "codex") && chance(0.5)) cd.recover_at = iso(at + int(1, 5) * 3_600_000);
    a.cooldowns.push(cd);
    a.status = "error";
    a.unavailable = true;
    a.next_retry_after = cd.retry_at;
  } else if (r < 0.12) {
    a.status = "error";
    a.unavailable = true;
    a.status_message = "unauthorized (refresh token invalid)";
  } else if (r < 0.15) {
    const at = startedAt + int(1, 4) * 3_600_000;
    a.cooldowns.push({
      scope: "model",
      model_key: pick(MODELS[provider] || ["model"]),
      reason: "quota",
      retry_at: iso(at),
      remaining_seconds: Math.round((at - startedAt) / 1000),
      backoff_level: 1,
      http_status: 429,
    });
  }

  // Passive quota windows, as read from response headers.
  if ((provider === "codex" || provider === "claude" || provider === "devin") && !a.disabled && chance(0.75)) {
    const s = {};
    const used = () => (chance(0.12) ? int(86, 99) : int(1, 80));
    if (provider === "codex") {
      for (const [w, minutes] of [["primary", 300], ["secondary", 10080]]) {
        s[`x-codex-${w}-used-percent`] = String(used());
        s[`x-codex-${w}-window-minutes`] = String(minutes);
        s[`x-codex-${w}-reset-after-seconds`] = String(int(600, minutes * 60));
        s[`x-codex-${w}-reset-at`] = String(Math.floor(startedAt / 1000) + int(600, minutes * 60));
      }
    } else if (provider === "claude") {
      for (const [w, span] of [["5h", 18_000], ["7d", 604_800]]) {
        s[`anthropic-ratelimit-unified-${w}-utilization`] = (used() / 100).toFixed(2);
        s[`anthropic-ratelimit-unified-${w}-reset`] = String(Math.floor(startedAt / 1000) + int(600, span));
      }
    } else {
      s.daily_quota_remaining_percent = String(int(5, 100));
      s.daily_quota_reset_at = iso(startedAt + int(1, 20) * 3_600_000);
      s.weekly_quota_remaining_percent = String(int(5, 100));
      s.weekly_quota_reset_at = iso(startedAt + int(1, 6) * 86_400_000);
    }
    a.quota = { observed_at: iso(startedAt - int(1, 30) * 60_000), signals: s };
  }
  return a;
}

const accounts = [];
for (let i = 0; i < N; i++) accounts.push(makeAccount(i));
if (IS_CASES) accounts.push(...scenarioAccounts(startedAt));
accounts.forEach((a, i) => reportAtStart(a, i, startedAt));
const sortAccounts = () => accounts.sort((x, y) => (x.name.toLowerCase() < y.name.toLowerCase() ? -1 : x.name.toLowerCase() > y.name.toLowerCase() ? 1 : 0));
sortAccounts();

/** The wire form of one account, cached until the account changes. */
function wire(a) {
  if (a._json) return a._json;
  const { _b, ...out } = a;
  delete out._json;
  delete out._own;
  if (readsQuota(a)) out.supports_quota = true;
  out.recent_requests = _b.map(([s, f], i) => ({ start: bucketStart(19 - i), success: s, failed: f }));
  // The server's list is sorted by key.
  const sorted = {};
  for (const k of Object.keys(out).sort()) sorted[k] = out[k];
  return (a._json = JSON.stringify(sorted));
}

/** Move every bucket window when the server-relative clock crosses a ten-minute boundary. */
function slideBuckets() {
  if (IS_CASES) return;
  const idx = Math.floor((Date.now() - bucketOrigin) / BUCKET_MS);
  while (bucketIndex < idx) {
    bucketIndex++;
    for (const a of accounts) {
      a._b.shift();
      a._b.push([0, 0]);
      a._json = null;
    }
  }
}

/** Live traffic: about CHURN of the accounts that can serve receive requests. */
function churn() {
  if (!CHURN) return;
  const live = accounts.filter((a) => !a.disabled && !a.unavailable);
  const k = Math.min(live.length, Math.max(live.length ? 1 : 0, Math.round(accounts.length * CHURN)));
  const seen = new Set();
  while (seen.size < k) {
    const a = live[Math.floor(rand() * live.length)];
    if (seen.has(a)) continue;
    seen.add(a);
    const ok = int(1, 4);
    const bad = chance(0.1) ? 1 : 0;
    a._b[19][0] += ok;
    a._b[19][1] += bad;
    a.success += ok;
    a.failed += bad;
    a._json = null;
  }
}

const find = (name, index) =>
  accounts.find((a) => (name ? a.name === name || a.id === name : true) && (index ? a.auth_index === index : true) && (name || index));

// ---------------------------------------------------------------------------------------------
// Configuration (kebab-case, as GET /admin/v0/config/effective returns it)
const clientKeys = scenarioClientKeys(startedAt);
let configVersion = 1;
/** The stored management key, which `--key` is until it is changed. */
const managementKey = () => config.management?.["secret-key"];
/** As the server: a stored value that looks like a bcrypt hash is taken for one, so no key matches it. */
const isManagementKey = (given) => given === managementKey() && !/^\$2[aby]\$./.test(given);
let config = {
  "config-version": 8,
  // --keyless is a fresh installation: no client key and no written host.
  server: { ...(!opt.keyless && { host: "" }), port: 8317, tls: { enable: false } },
  management: { "allow-remote": false, "secret-key": KEY },
  access: { "api-keys": opt.keyless ? [] : clientKeys.entries },
  routing: { strategy: "soonest-reset", retry: { "request-retry": 3, "max-retry-interval": 30 }, "session-affinity": true },
  requests: {
    "proxy-url": IS_CASES ? "socks5://gateway:mock-password@127.0.0.1:1080" : "",
    payload: {
      default: [{ models: [{ name: "gemini-*", protocol: "gemini" }], params: { "generationConfig.thinkingConfig.thinkingBudget": 32768 } }],
      "default-raw": [],
      override: [{ models: [{ name: "gpt-5*" }], params: { "reasoning.effort": "high" } }],
      "override-raw": [],
      filter: [],
    },
  },
  "api-keys": {
    claude: [{ name: "team", keys: [{ "api-key": `sk-ant-${hex(32)}` }] }],
    codex: [{ name: "relay", "base-url": "https://relay.example.invalid/v1", models: [{ name: "gpt-5-codex" }, { name: "relay-private" }], prices: { multiplier: 0.3 }, keys: [{ "api-key": `sk-${hex(32)}` }] }],
    gemini: [{ name: "studio", keys: [{ "api-key": `AIza${hex(35)}` }] }],
    vertex: [],
    "openai-compatibility": [{ name: "openrouter", "base-url": "https://openrouter.example.invalid/api/v1", keys: [{ "api-key": `sk-or-${hex(32)}` }] }],
    interactions: [],
    xai: [],
    meta: [],
  },
  oauth: {
    "model-alias": { claude: [{ name: "claude-sonnet-4-5", alias: "sonnet" }], codex: [] },
    "excluded-models": { claude: ["claude-3-*"], codex: [] },
  },
  // A fresh installation has no own prices either.
  ...(!opt.keyless && { "model-prices": [{ match: "claude-opus-*", input: 12, output: 60 }] }),
  client: {},
  multimedia: {},
  observability: { logs: { "logging-to-file": true }, usage: { "usage-statistics-enabled": true } },
};
// The sections of the configuration; the server refuses a write that names any other.
// ponytail: names below a section are not checked, which needs the server's schema.
const SECTIONS = new Set([...Object.keys(config), "model-routers", "models", "model-prices"]);
const walk = (root, parts) => parts.reduce((v, k) => (v && typeof v === "object" && Object.hasOwn(v, k) ? v[k] : undefined), root);
const emptyLike = (v) => v == null || (typeof v === "object" && Object.keys(v).length === 0);
function withoutAuth(value) {
  if (Array.isArray(value)) return value.map(withoutAuth);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !["auth_index", "auth-index"].includes(key)).map(([key, item]) => [key, withoutAuth(item)]));
}
let nextIdentity = 1;
const newIdentity = () => createHash("sha256").update(`${opt.seed}:${nextIdentity++}`).digest("hex").replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-8$4-$5");
function identify(document, before = {}) {
  const providers = new Set();
  const routers = new Set();
  const clients = new Set();
  const assign = (entry, used, base) => {
    const valid = (id) => typeof id === "string" && /^[A-Za-z0-9_.-]+$/.test(id) && !used.has(id);
    let id = [entry["@id"], entry.name?.trim()].find(valid);
    for (let n = 1; !id; n++) if (valid(`${base}-${n}`)) id = `${base}-${n}`;
    entry["@id"] = id;
    used.add(id);
  };
  for (const [family, list] of Object.entries(document["api-keys"] || {})) {
    for (const entry of list || []) {
      assign(entry, providers, family);
      const children = new Set();
      for (const key of entry.keys || []) {
        if (!key["@id"]) key["@id"] = newIdentity();
        if (children.has(key["@id"])) throw new Error("duplicate provider key @id");
        children.add(key["@id"]);
        key.auth_index = createHash("sha256").update(`${entry["@id"]}:${key["api-key"]}`).digest("hex").slice(0, 16);
      }
    }
  }
  for (const entry of document["model-routers"] || []) assign(entry, routers, "router");
  if (document.access?.["api-keys"]) document.access["api-keys"] = document.access["api-keys"].map((key) => {
    const entry = typeof key === "string" ? { key } : key;
    if (!entry["@id"]) entry["@id"] = before.access?.["api-keys"]?.find((stored) => stored.key === entry.key)?.["@id"] || newIdentity();
    assign(entry, clients, "key");
    return entry;
  });
  return document;
}
if (IS_CASES) Object.assign(config["api-keys"], scenarioKeyGroups());
identify(config);
const secretFields = new Set(["api-key", "key", "secret-key", "credential", "username", "password", "token", "access-token", "refresh-token", "client-secret", "authorization", "cookie"]);
function mask(value, field = "", headers = false) {
  let credentialUrl = false;
  if (typeof value === "string") {
    try { const url = new URL(value); credentialUrl = !!(url.username || url.password || url.search); } catch { credentialUrl = false; }
  }
  if ((headers || secretFields.has(field) || credentialUrl) && value != null && value !== "") return "$secret";
  if (Array.isArray(value)) return value.map((item) => mask(item, field, headers));
  if (!value || typeof value !== "object") return value;
  // `@description` is where the mock keeps a client key's name; the configuration does not show it.
  const shownEntries = Object.entries(value).filter(([key]) => key !== "@description");
  const masked = (key, item) => key === "proxy-url" ? maskedProxy(item) : mask(item, key, field === "headers" || field === "header-defaults");
  return Object.fromEntries(shownEntries.map(([key, item]) => [key, masked(key, item)]));
}
function shownConfig(document) {
  const shown = mask(document);
  return shown;
}
// As the server on an import or a restore, a `$secret` beside an address or header that changed is refused: the stored secret
// would go somewhere else.
const DESTINATIONS = ["type", "url", "urls", "headers", "header-defaults", "host", "port", "public-ip", "udp-port-min", "udp-port-max", "header-name"];
function sameWithPlaceholders(value, stored) {
  if (value === "$secret" && stored !== undefined) return true;
  if (typeof stored === "string" && value === maskedProxy(stored)) return true;
  if (!value || !stored || typeof value !== "object" || typeof stored !== "object") return value === stored;
  const names = Object.keys(value);
  return names.length === Object.keys(stored).length && names.every((name) => sameWithPlaceholders(value[name], stored[name]));
}
function movesSecret(value, before) {
  const moved = Object.keys({ ...before, ...value })
    .filter((name) => DESTINATIONS.includes(name) || name.endsWith("-url"))
    .some((name) => !sameWithPlaceholders(value[name], before?.[name]));
  return moved && JSON.stringify(value).includes('"$secret"');
}
function resolveHiddenSecrets(value, before, isReplacing = false) {
  if (value === "$secret") {
    if (before === undefined || before === "$secret") throw new Error("masked value has no stored identity");
    return structuredClone(before);
  }
  if (Array.isArray(value)) {
    const used = new Set();
    return value.map((item) => {
      let stored;
      if (JSON.stringify(item)?.includes("$secret")) {
        const candidates = (Array.isArray(before) ? before : []).filter((candidate) => item?.["@id"]
          ? candidate?.["@id"] === item["@id"]
          : isDeepStrictEqual(mask(withoutAuth(candidate)), mask(withoutAuth(item))));
        if (candidates.length !== 1 || used.has(candidates[0])) throw new Error("masked value has no unambiguous stored identity");
        stored = candidates[0];
        used.add(stored);
      }
      return resolveHiddenSecrets(item, stored, isReplacing);
    });
  }
  if (!value || typeof value !== "object") return value;
  if (isReplacing && movesSecret(value, before)) throw Object.assign(new Error("send the secret again to change where it is sent"), { code: "secret_destination_changed" });
  const resolved = (key, item) => key === "proxy-url" ? resolvedProxy(item, before?.[key]) : resolveHiddenSecrets(item, before?.[key], isReplacing);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolved(key, item)]));
}
function resources(document) {
  const list = [];
  const add = (kind, id, spec, ord = 0, more = {}) => list.push({ kind, id, ord, description: "", spec: withoutAuth(spec), ...more });
  // As the server: an ellipsis and the last four characters, the ellipsis alone under 12.
  const masked = (key) => `\u2026${key.length < 12 ? "" : key.slice(-4)}`;
  for (const [id, value] of Object.entries(document)) {
    if (["config-version", "api-keys", "model-routers"].includes(id)) continue;
    const spec = structuredClone(value);
    if (id === "access") delete spec["api-keys"];
    if (Object.keys(spec).length) add("setting", id, spec);
  }
  for (const [family, groups] of Object.entries(document["api-keys"] || {})) groups.forEach((entry, ord) => {
    const { "@id": id, ...spec } = entry;
    const keys = (spec.keys || []).filter((k) => k["api-key"]).map((k) => ({ id: k["@id"], masked_key: masked(k["api-key"]) }));
    add("provider", id, { ...spec, type: family }, ord, keys.length ? { keys } : {});
  });
  (document.access?.["api-keys"] || []).forEach((entry, ord) => {
    const { "@id": id, "@description": description = "", ...spec } = entry;
    add("client-key", id, spec, ord, { description });
  });
  (document["model-routers"] || []).forEach(({ "@id": id, ...spec }, ord) => add("router", id, spec, ord));
  return list;
}
const resourceKey = ({ kind, id }) => `${kind}/${id}`;
const resourceRevisions = new Map(resources(config).map((resource) => [resourceKey(resource), { rev: 1, created_rev: 1 }]));
function readResources(document = config) {
  return resources(document).map((resource) => ({ ...resource, ...resourceRevisions.get(resourceKey(resource)) }));
}
// An ellipsis and the last four characters, only the ellipsis for a key of under 12 characters.
const maskedKey = (key) => (key.length < 12 ? "…" : `…${key.slice(-4)}`);
const shownResource = (resource) => ({
  ...resource,
  ...(resource.kind === "client-key" && { masked_key: maskedKey(resource.spec.key) }),
  spec: mask(resource.spec),
});
function replaceClientKey(document, id, spec, description, deleting) {
  document.access ??= {};
  const list = document.access["api-keys"] ??= [];
  if (!deleting) checkClientKey(spec, list.filter((entry) => entry["@id"] !== id));
  const index = list.findIndex((entry) => entry["@id"] === id);
  if (deleting) list.splice(index, 1);
  else {
    const entry = { "@id": id, ...spec, ...(description && { "@description": description }) };
    if (index < 0) list.push(entry);
    else list[index] = entry;
  }
}
function replaceResource(document, operation, existing) {
  const { kind, id } = operation;
  const deleting = operation.op === "delete";
  const spec = deleting ? undefined : resolveHiddenSecrets(withoutAuth(operation.op === "patch" ? mergePatch(existing.spec, operation.patch) : operation.spec), existing?.spec);
  // As the server: a put or a patch that leaves the description out keeps it.
  const description = operation.description ?? existing?.description ?? "";
  if (kind === "client-key") replaceClientKey(document, id, spec, description, deleting);
  else throw new Error("unsupported resource kind");
}
function mergePatch(value, patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return structuredClone(patch);
  const result = value && typeof value === "object" && !Array.isArray(value) ? structuredClone(value) : {};
  for (const [key, item] of Object.entries(patch)) {
    if (item === null) delete result[key];
    else result[key] = mergePatch(result[key], item);
  }
  return result;
}
function parentAtPath(document, parts) {
  let parent = document;
  for (const key of parts) {
    if (!parent || typeof parent !== "object") throw new Error("not a mapping or list");
    if (Array.isArray(parent) && (!/^\d+$/.test(key) || Number(key) >= parent.length)) throw new Error("no list entry");
    if (!Object.hasOwn(parent, key)) Object.defineProperty(parent, key, { value: {}, enumerable: true, writable: true, configurable: true });
    parent = parent[key];
  }
  return parent;
}
function mutatePath(document, parts, value, unset) {
  if (!parts.length) {
    if (unset || !value || typeof value !== "object" || Array.isArray(value)) throw new Error("the whole config must be a mapping");
    return value;
  }
  const parent = parentAtPath(document, parts.slice(0, -1));
  const key = parts.at(-1);
  if (!parent || typeof parent !== "object") throw new Error("not a mapping or list");
  if (Array.isArray(parent)) {
    const index = Number(key);
    if (!/^\d+$/.test(key) || index > parent.length || (unset && index === parent.length)) throw new Error("no list entry");
    if (unset) parent.splice(index, 1);
    else parent[index] = value;
  } else if (unset) delete parent[key];
  else Object.defineProperty(parent, key, { value, enumerable: true, writable: true, configurable: true });
  return document;
}

// ---------------------------------------------------------------------------------------------
// Logs, OAuth sessions, usage
const logs = [];
const LOG_MESSAGES = [
  ["info", "GIN", "200 | 1.2ms | 127.0.0.1 | GET /admin/v0/credentials"],
  ["info", "", "request: POST /v1/messages model=claude-sonnet-4-5 auth=%A"],
  ["info", "", "response: 200 OK in 2.3s tokens in=812 out=1204"],
  ["warn", "", "credential %A cooling after upstream 429, retry in 30m"],
  ["error", "", "upstream error 502 from api.anthropic.com, retrying on next credential"],
  ["debug", "", "scheduler picked %A strategy=soonest-reset"],
];
function logLine() {
  const [lvl, , msg] = pick(LOG_MESSAGES);
  const t = new Date().toISOString().replace("T", " ").slice(0, 19);
  const id = lvl === "debug" ? "--------" : hex(8);
  const a = accounts.length ? pick(accounts).auth_index : "none";
  return `[${t}] [${id}] [${lvl.padEnd(5)}] [handler.go:${int(40, 900)}] ${msg.replace("%A", a)}`;
}
for (let i = 0; i < 400; i++) logs.push(logLine());
const errorLogs = [
  { name: `error-v1-messages-2026-11-08T03-12-44-${hex(8)}.log`, size: 4231, modified: Math.floor(startedAt / 1000) - 3600 },
  { name: `error-v1-responses-2026-11-07T21-40-02-${hex(8)}.log`, size: 9120, modified: Math.floor(startedAt / 1000) - 36000 },
];

const sessions = new Map();
/** Live dashboard sessions: the id in the cookie, and the dashboard token that goes with it. */
const dashboardSessions = new Map();
const sessionId = (req) => /(?:^|;\s*)cooker_session=([^;]+)/.exec(req.headers.cookie || "")?.[1];

/** Per-provider usage payloads a quota check parses (src/core.ts quotaWindows). */
function usagePayload(url) {
  const used = () => int(3, 95);
  const reset = (h) => iso(Date.now() + h * 3_600_000);
  if (url.includes("anthropic.com"))
    return { five_hour: { utilization: used(), resets_at: reset(3) }, seven_day: { utilization: used(), resets_at: reset(90) } };
  if (url.includes("chatgpt.com"))
    return {
      rate_limit: {
        primary_window: { used_percent: used(), limit_window_seconds: 18000, reset_after_seconds: 7200 },
        secondary_window: { used_percent: used(), limit_window_seconds: 604800, reset_after_seconds: 300000 },
      },
    };
  return {};
}

// ---------------------------------------------------------------------------------------------
// HTTP
const routes = [];
const on = (method, pattern, handler, isPublic = false) => routes.push({ method, re: new RegExp(`^${pattern}$`), handler, isPublic });
// The one error shape of /admin.
const adminError = (status, code, detail = code, pointer) => ({
  errors: [{ request_id: randomUUID(), code, status, title: code, detail, links: [], ...(pointer && { pointer }) }],
});
const refuse = (status, code, detail, pointer) => ({ status, body: adminError(status, code, detail, pointer) });
// A refusal with a status of its own, else the path that could not be applied.
const refusedOperation = (error) =>
  error.status ? refuse(error.status, error.code, error.message, error.pointer) : refuse(400, "invalid_path", error.message);
const ok = (body = { status: "ok" }, status = 200) => ({ status, body });
const text = (status, body, type = "text/plain; charset=utf-8", headers = {}) => ({ status, raw: body, type, headers });

function obj(ctx) {
  try {
    const v = JSON.parse(ctx.body.toString("utf8") || "null");
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
const str = (v) => (typeof v === "string" ? v.trim() : "");

/** A sign-in: the session `terms` ask for, in place of the one whose cookie `req` carries. */
function startSession(terms, req) {
  const fresh = randomBytes(32).toString("base64url");
  const token = opt.token ?? randomBytes(32).toString("base64url");
  dashboardSessions.delete(sessionId(req));
  dashboardSessions.set(fresh, token);
  const age = terms.remember ? 30 * 86400 : 7 * 86400;
  const path = typeof terms.path === "string" && terms.path.startsWith("/") ? terms.path : "/";
  const cookie = `cooker_session=${fresh}; Path=${path}; Max-Age=${age}; HttpOnly; SameSite=Strict`;
  return { ...ok({ dashboard_token: token }), headers: { "Set-Cookie": cookie } };
}
const openedAt = addPasskeyRoutes({
  ...{ on, ok, refuse, obj, startSession },
  endSessions: () => dashboardSessions.clear(),
  version: API_VERSION,
  isOff: opt["no-passkeys"],
  hasSome: IS_CASES,
  management: () => config.management,
});

// Config: each operation observes earlier operations, but failures publish none of them.
on("GET", "/admin/v0/config/effective", () => ok(shownConfig(config)));
on("GET", "/admin/v0/config/revisions", () => ok({ revisions: [{ rev: configVersion }], links: [] }));
on("GET", "/admin/v0/config/resources/([^/]+)", (ctx) => {
  const kind = decodeURIComponent(ctx.m[1]);
  if (!["setting", "provider", "client-key", "router"].includes(kind)) return refuse(400, "invalid_kind");
  return { ...ok({ resources: readResources().filter((resource) => resource.kind === kind).map(shownResource), links: [] }), headers: { ETag: `"${configVersion}"` } };
});
on("GET", "/admin/v0/config/resources/([^/]+)/([^/]+)", (ctx) => {
  const resource = readResources().find((entry) => entry.kind === decodeURIComponent(ctx.m[1]) && entry.id === decodeURIComponent(ctx.m[2]));
  if (!resource) return refuse(404, "not_found");
  const include = ctx.q.get("include_secrets");
  if (include !== null && !["true", "false"].includes(include)) return refuse(400, "invalid_query");
  const shown = shownResource(resource);
  return { ...ok(include === "true" ? { ...shown, spec: resource.spec } : shown), headers: { ETag: `"${resource.rev}"` } };
});
on("GET", "/admin/v0/config/export", (ctx) => {
  const include = ctx.q.get("include_secrets");
  if (include !== null && !["true", "false"].includes(include)) return refuse(400, "invalid_query");
  const items = resources(config).map((resource) => include === "true" ? resource : shownResource(resource));
  return ok({ format: "cooker-config", version: 1, revision: configVersion, resources: items });
});
function validOperation(operation) {
  if (!operation) return false;
  if (["set", "unset"].includes(operation.op)) return typeof operation.path === "string" && (operation.op !== "set" || Object.hasOwn(operation, "value"));
  if (operation.op === "check") return typeof operation.kind === "string" && typeof operation.id === "string";
  return ["put", "patch", "delete"].includes(operation.op) && operation.kind === "client-key" && typeof operation.id === "string" && /^[A-Za-z0-9_.-]+$/.test(operation.id) && (operation.op !== "put" || Object.hasOwn(operation, "spec")) && (operation.op !== "patch" || Object.hasOwn(operation, "patch"));
}
function matchesExpectation(document, parts, operation) {
  if (!Object.hasOwn(operation, "expect")) return true;
  const now = withoutAuth(walk(shownConfig(document), parts));
  const expect = withoutAuth(operation.expect);
  return isDeepStrictEqual(now, expect) || (emptyLike(now) && emptyLike(expect));
}
function applyOperation(document, operation) {
  const before = structuredClone(document);
  if (["set", "unset"].includes(operation.op)) {
    const parts = operation.path.split("/").filter(Boolean);
    if (!matchesExpectation(document, parts, operation)) return { error: refuse(412, "precondition_failed") };
    document = mutatePath(document, parts, withoutAuth(operation.value), operation.op === "unset");
    document = resolveHiddenSecrets(document, before);
  } else {
    const existing = readResources(document).find((resource) => resource.kind === operation.kind && resource.id === operation.id);
    if ((operation.if_absent && existing) || (operation.if_rev !== undefined && existing?.rev !== operation.if_rev)) return { error: refuse(412, "precondition_failed") };
    if (operation.op !== "put" && !existing) return { error: refuse(404, "not_found") };
    if (operation.op === "check") return operation.revisions && !operation.revisions.includes(existing.rev) ? { error: refuse(412, "precondition_failed") } : { document };
    replaceResource(document, operation, existing);
  }
  return { document: identify(document, before) };
}
function publishConfig(next) {
  const before = new Map(resources(config).map((resource) => [resourceKey(resource), resource]));
  const after = resources(next);
  const keys = new Set(after.map(resourceKey));
  for (const key of resourceRevisions.keys()) if (!keys.has(key)) resourceRevisions.delete(key);
  for (const resource of after) {
    const key = resourceKey(resource);
    if (!isDeepStrictEqual(before.get(key), resource)) resourceRevisions.set(key, { rev: configVersion + 1, created_rev: resourceRevisions.get(key)?.created_rev ?? configVersion + 1 });
  }
  // As the server: another management key ends every dashboard session.
  if (next.management?.["secret-key"] !== managementKey()) dashboardSessions.clear();
  dropCounts(next.access?.["api-keys"] ?? [], clientKeys.counts);
  config = next;
  configVersion++;
  history.set(configVersion, structuredClone(config));
}
/**
 * What the server reads only when it starts. Without a written host and without a client key it
 * listens on this computer only.
 */
function startupSettings(document) {
  const { host, port = 8317, tls, "trusted-proxies": proxies } = document.server ?? {};
  const listens = host ?? (document.access?.["api-keys"]?.length ? "" : "127.0.0.1");
  return [listens, port, tls, proxies];
}
const startup = startupSettings(config);
const needsRestart = (next) => !isDeepStrictEqual(startupSettings(next), startup);

/** The stored configuration after each revision, for a restore. */
const history = new Map([[configVersion, structuredClone(config)]]);

/** What a write from `config` to `next` changes, resource by resource, with secrets hidden. */
function changesBetween(next) {
  const at = (document) => new Map(resources(document).map((resource) => [resourceKey(resource), resource]));
  const before = at(config);
  const after = at(next);
  const shown = (resource) => (resource ? { ord: resource.ord, description: resource.description, spec: mask(resource.spec) } : null);
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((key) => !isDeepStrictEqual(before.get(key), after.get(key)))
    .map((key) => {
      const { kind, id } = before.get(key) ?? after.get(key);
      return { kind, id, before: shown(before.get(key)), after: shown(after.get(key)) };
    });
}

/** Replaces the whole configuration with `shown`, whose `$secret` values keep what is stored. */
function replaceAll(ctx, shown) {
  const condition = ctx.req.headers["if-match"];
  if (!condition) return refuse(428, "precondition_required");
  if (condition !== `"${configVersion}"`) return refuse(412, "precondition_failed");
  const query = ctx.q.get("dry_run");
  if (query !== null && !["true", "false"].includes(query)) return refuse(400, "invalid_query");
  const dryRun = query === "true";
  let next;
  try {
    next = identify(resolveHiddenSecrets(shown, config, true), config);
  } catch (error) {
    return refuse(422, error.code ?? "invalid_config", error.message);
  }
  const changes = changesBetween(next);
  const written = !dryRun && changes.length > 0;
  if (written) publishConfig(next);
  return ok({ revision: configVersion, written, dry_run: dryRun, changes, restart_required: needsRestart(next) });
}

/** The configuration tree an export's resources stand for. */
function documentOf(items) {
  const document = { "config-version": config["config-version"], "api-keys": {}, "model-routers": [], access: {} };
  for (const { kind, id, spec, description } of [...items].sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0))) {
    if (kind === "setting") document[id] = id === "access" ? { ...spec, ...document.access } : spec;
    else if (kind === "provider") {
      const { type, ...rest } = spec;
      (document["api-keys"][type] ??= []).push({ "@id": id, ...rest });
    } else if (kind === "client-key") (document.access["api-keys"] ??= []).push({ "@id": id, ...spec, ...(description && { "@description": description }) });
    else document["model-routers"].push({ "@id": id, ...spec });
  }
  for (const family of Object.keys(config["api-keys"])) document["api-keys"][family] ??= [];
  if (!document["model-routers"].length) delete document["model-routers"];
  return document;
}

on("POST", "/admin/v0/config/revisions/([0-9]+)/restore", (ctx) => {
  const then = history.get(Number(ctx.m[1]));
  return then ? replaceAll(ctx, mask(then)) : refuse(404, "not_found", "no such revision");
});
on("POST", "/admin/v0/config/import", (ctx) => {
  const file = obj(ctx);
  if (file?.format !== "cooker-config" || file.version !== 1 || !Array.isArray(file.resources)) return refuse(422, "invalid_export", "unsupported config export format or version");
  return replaceAll(ctx, documentOf(file.resources));
});

// As the server, `?dry_run=true` asks only what would change, and the body holds nothing but `ops`.
function applyRequest(ctx) {
  const query = ctx.q.get("dry_run");
  if (query !== null && !["true", "false"].includes(query)) return { error: refuse(400, "invalid_query") };
  const body = obj(ctx);
  if (!Array.isArray(body?.ops) || Object.keys(body).length > 1) return { error: refuse(400, "invalid_body") };
  return { body, dryRun: query === "true" };
}
on("POST", "/admin/v0/config/apply", (ctx) => {
  const condition = ctx.req.headers["if-match"];
  if (!condition) return refuse(428, "precondition_required");
  if (condition !== `"${configVersion}"`) return refuse(412, "precondition_failed");
  const { body, dryRun, error } = applyRequest(ctx);
  if (error) return error;
  let next = structuredClone(config);
  for (const operation of body.ops) {
    if (!validOperation(operation)) return refuse(400, "invalid_body");
    try {
      const result = applyOperation(next, operation);
      if (result.error) return result.error;
      next = result.document;
    } catch (error) {
      return refusedOperation(error);
    }
  }
  const unknown = Object.keys(next).find((name) => !SECTIONS.has(name));
  if (unknown !== undefined) return refuse(422, "invalid_config", `unknown setting config.${unknown}`);
  const wrong = priceProblem(next);
  if (wrong) return refuse(422, "invalid_config", "a price is out of range", wrong);
  const written = !dryRun && !isDeepStrictEqual(config, next);
  if (written) publishConfig(next);
  return ok({ revision: configVersion, written, dry_run: dryRun, changes: [], restart_required: needsRestart(next) });
});

// Credentials
const CREDENTIALS = "/admin/v0/credentials";
/** A change of the stored document: the next write has to name its new hash. */
function stored(a) {
  a.document_hash = createHash("sha256").update(randomUUID()).digest("hex");
  a.updated_at = iso(Date.now());
  a._json = null;
}
/** The credential of `/credentials/{id}`, or the refusal of its write without the current hash. */
function credential(ctx, writes) {
  const given = ctx.req.headers["if-match"];
  if (writes && !given) return { refused: refuse(428, "precondition_required") };
  const a = accounts.find((x) => x.id === decodeURIComponent(ctx.m[1]));
  if (!a) return { refused: refuse(404, "not_found", "no such credential") };
  if (writes && given !== `"${a.document_hash}"`) return { refused: refuse(412, "precondition_failed") };
  return { a };
}
const shown = (a) => ({ status: 200, raw: wire(a), type: "json", headers: { ETag: `"${a.document_hash}"` } });
on("GET", CREDENTIALS, (ctx) => {
  slideBuckets();
  churn();
  const limit = ctx.q.has("limit") ? Number(ctx.q.get("limit")) : accounts.length;
  if ([...ctx.q.keys()].some((k) => !["name", "limit", "marker"].includes(k)) || !(limit >= 0)) return refuse(400, "invalid_request");
  const name = ctx.q.get("name");
  const list = accounts.filter((a) => !name || a.name === name);
  const from = ctx.q.has("marker") ? list.findIndex((a) => a.id === ctx.q.get("marker")) + 1 : 0;
  const page = list.slice(from, from + limit);
  const links = from + limit < list.length && page.length ? [{ rel: "next", href: `${CREDENTIALS}?limit=${limit}&marker=${encodeURIComponent(page.at(-1).id)}` }] : [];
  return { status: 200, raw: `{"observed_at":${JSON.stringify(iso(Date.now()))},"credentials":[${page.map(wire).join(",")}],"links":${JSON.stringify(links)}}`, type: "json" };
});
const old = (file) => accounts.find((a) => a.name === file);
/** Whether `file` is new, or with `replaces` still the document it names. */
const uploadable = (file, replaces) => (replaces ? replaces === `"${old(file)?.document_hash}"` : !old(file));
/** The files of an upload that can be saved, with their metadata, and those that cannot. */
function sortUpload(parts) {
  const saved = [],
    failed = [];
  const fail = (name, detail) => failed.push({ name, code: "invalid_credential", detail });
  for (const [, file, content] of parts) {
    if (!file.toLowerCase().endsWith(".json")) {
      fail(file, "file must be .json");
      continue;
    }
    try {
      const meta = JSON.parse(content);
      if (!meta || typeof meta !== "object" || Array.isArray(meta)) throw new Error("not an object");
      saved.push([file, meta]);
    } catch {
      fail(file, "invalid auth file: not a JSON object, at line 1 column 0");
    }
  }
  return { saved, failed };
}
on("POST", CREDENTIALS, (ctx) => {
  const { "if-match": replaces, "if-none-match": added } = ctx.req.headers;
  if (!replaces && added !== "*") return refuse(428, "precondition_required");
  const type = ctx.req.headers["content-type"] || "";
  if (!type.startsWith("multipart/form-data")) return refuse(400, "invalid_request", "invalid multipart form");
  const raw = ctx.body.toString("utf8");
  const parts = [...raw.matchAll(/filename="([^"]+)"\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)\r\n--/g)];
  if (!parts.length) return refuse(400, "invalid_request", "no files uploaded");
  const { saved, failed } = sortUpload(parts);
  if (!saved.length) return refuse(400, failed[0].code, failed[0].detail);
  if (saved.some(([file]) => !uploadable(file, replaces))) return refuse(412, "precondition_failed");
  for (const [file, meta] of saved) {
    const a = makeAccount(accounts.length);
    a.name = a.id = file;
    a.path = `/var/lib/cooker/auth/${file}`;
    if (typeof meta.type === "string") a.provider = meta.type;
    if (typeof meta.email === "string") a.email = a.account = meta.email;
    stored(a);
    if (replaces) accounts.splice(accounts.indexOf(old(file)), 1);
    accounts.push(a);
  }
  sortAccounts();
  return { status: failed.length ? 207 : 200, body: { saved: saved.map(([file]) => file), failed } };
});
on("DELETE", `${CREDENTIALS}/([^/]+)`, (ctx) => {
  const { a, refused } = credential(ctx, true);
  if (refused) return refused;
  accounts.splice(accounts.indexOf(a), 1);
  return { status: 204, raw: "", type: "json" };
});
on("POST", `${CREDENTIALS}/batch`, (ctx) => {
  const { deletions = [], updates = [] } = obj(ctx) ?? {};
  if (!deletions.length === !updates.length) return refuse(400, "invalid_credential_batch");
  const items = [...deletions, ...updates];
  if (items.some((x) => !x.document_hash)) return refuse(428, "precondition_required");
  const named = items.map((x) => accounts.find((a) => a.id === x.id));
  if (named.includes(undefined)) return refuse(404, "not_found", "no such credential");
  if (named.some((a, i) => a.document_hash !== items[i].document_hash)) return refuse(412, "precondition_failed", "a credential precondition failed");
  for (const a of named.slice(0, deletions.length)) accounts.splice(accounts.indexOf(a), 1);
  updates.forEach((x, i) => {
    toggle(named[i], x.disabled);
    stored(named[i]);
  });
  return ok({ deleted: deletions.length, updated: updates.length });
});
const detail = (a) => ({ ...ok({ ...JSON.parse(wire(a)), ...settingsOf(a) }), headers: { ETag: `"${a.document_hash}"` } });
on("GET", `${CREDENTIALS}/([^/]+)`, (ctx) => {
  const { a, refused } = credential(ctx);
  return refused ?? detail(a);
});
const listed = (a) => modelsOf(a, MODELS[a.provider] || [], config);
on("GET", `${CREDENTIALS}/([^/]+)/models`, (ctx) => {
  const { a, refused } = credential(ctx);
  return refused ?? ok({ models: listed(a), links: [] });
});
on("POST", `${CREDENTIALS}/([^/]+)/test`, (ctx) => {
  const { a, refused } = credential(ctx);
  if (refused) return refused;
  const tested = testAccount(a, str(obj(ctx)?.model), listed(a));
  a._json = null;
  return tested.result ? ok(tested.result) : refuse(...tested.refused);
});
on("POST", `${CREDENTIALS}/([^/]+)/quota/fetch`, (ctx) => {
  const { a, refused } = credential(ctx);
  if (refused) return refused;
  if (!readsQuota(a)) return refuse(501, "quota.no_provider", "no quota provider for this credential");
  const [code, why, verify] = quotaFailure(a) ?? [];
  if (code) {
    const { errors } = adminError(502, code, why);
    return { status: 502, body: { errors: [{ ...errors[0], ...(verify && { verify }) }] } };
  }
  a._json = null;
  return ok(readQuota(a, Date.now()));
});
on("GET", `${CREDENTIALS}/([^/]+)/download`, (ctx) => {
  const { a, refused } = credential(ctx);
  if (refused) return refused;
  const body = JSON.stringify({ type: a.provider, email: a.email, access_token: "mock-access-token", refresh_token: "mock-refresh-token", expired: iso(Date.now() + 3_600_000) });
  return text(200, body, "application/json", { "Content-Disposition": `attachment; filename="${a.name}"` });
});
function toggle(a, disabled) {
  a.disabled = disabled;
  a.status = disabled ? "disabled" : "active";
  a.status_message = disabled ? "disabled via management API" : "";
}
on("PATCH", `${CREDENTIALS}/([^/]+)`, (ctx) => {
  const { a, refused } = credential(ctx, true);
  if (refused) return refused;
  const b = obj(ctx);
  const keys = ["note", "priority", "weight", "request_retry"].filter((k) => b && k in b);
  const own = ["proxy_url", "prefix", "headers", "excluded_models"].filter((k) => b && k in b);
  if (typeof b?.disabled === "boolean") toggle(a, b.disabled);
  else if (!keys.length && !own.length) return refuse(400, "invalid_request", "no fields to update");
  const refusal = own.length && writeSettings(a, b);
  if (refusal) return refuse(...refusal);
  for (const k of keys) {
    if (b[k] === null || b[k] === "") delete a[k];
    else a[k] = b[k];
  }
  stored(a);
  return detail(a);
});
on("POST", `${CREDENTIALS}/([^/]+)/refresh`, (ctx) => {
  const { a, refused } = credential(ctx);
  if (refused) return refused;
  if (a.provider === "vertex") return refuse(409, "not_renewable", "This credential cannot be renewed. Sign in again.");
  a.last_refresh = iso(Date.now());
  stored(a);
  return shown(a);
});
on("POST", `${CREDENTIALS}/([^/]+)/cooldown/reset`, (ctx) => {
  const { a, refused } = credential(ctx);
  if (refused) return refused;
  a.cooldowns = [];
  a.verification_url = null;
  if (a.status === "error" && !/unauthorized/.test(a.status_message)) (a.status = "active"), (a.unavailable = false), delete a.next_retry_after;
  a._json = null;
  return ok({ models: MODELS[a.provider] || [] });
});
on("GET", "/admin/v0/models/definitions", (ctx) => {
  const channel = (ctx.q.get("channel") || "").trim().toLowerCase();
  const ids = MODELS[channel];
  if (!ids) return refuse(400, "unknown_channel");
  return ok({
    channel,
    links: [],
    models: ids.map((id) => ({ id, object: "model", created: 1_750_000_000, owned_by: channel, type: channel, display_name: id.replace(/-/g, " "), context_length: 200_000, max_completion_tokens: 64_000 })),
  });
});

// Prices
on("GET", "/admin/v0/model-prices", () => {
  const providers = new Set(accounts.filter((a) => !a.disabled).map((a) => a.provider));
  return ok(modelPrices(config, [...providers].sort(), MODELS, startedAt));
});

// Probes
/**
 * A provider's model list, for a key test: a host named `down` does not answer, a key holding
 * `refused` is turned away, and a stored key is found by its `auth_index`.
 */
function modelList(b) {
  const url = URL.parse(str(b.url));
  if (!url || !url.pathname.endsWith("/models")) return null;
  if (url.hostname.startsWith("down.")) return refuse(502, "invalid_response", "request failed");
  const stored = str(b.auth_index);
  if (stored && !Object.values(config["api-keys"]).flat().some((group) => (group.keys ?? []).some((key) => key.auth_index === stored)))
    return refuse(400, "probe.no_token", "auth credential not found for auth_index");
  const answer = (status_code, body) => ok({ status_code, header: { "Content-Type": ["application/json"] }, body: JSON.stringify(body) });
  if (Object.values(b.header ?? {}).some((value) => String(value).includes("refused")))
    return answer(401, { error: { message: "Incorrect API key provided." } });
  if (url.pathname.startsWith("/v1beta/")) return answer(200, { models: MODELS.gemini.map((id) => ({ name: `models/${id}` })) });
  const family = url.hostname.includes("anthropic") ? "claude" : "codex";
  return answer(200, { object: "list", data: MODELS[family].map((id) => ({ id, object: "model" })) });
}

on("POST", "/admin/v0/probes", (ctx) => {
  const b = obj(ctx);
  if (!b || !str(b.url) || !str(b.method)) return refuse(400, "invalid_body", "invalid body");
  const list = modelList(b);
  if (list) return list;
  const account = find("", str(b.auth_index));
  if (str(b.auth_index) && !account) return refuse(400, "probe.no_token", "auth credential not found for auth_index");
  const usage = () => usagePayload(str(b.url));
  const answer = account && (codexAnswer(account, b, usage) || claudeAnswer(account, b, usage));
  const [status_code, body] = answer || [200, usage()];
  return { status: 200, body: { status_code, header: { "Content-Type": ["application/json"] }, body: JSON.stringify(body) } };
});
on("GET", "/admin/v0/server/latest-version", () =>
  opt.release === "none"
    ? refuse(502, "invalid_response", "missing release version")
    : ok({ latest_version: opt.release }),
);

// Usage
const keysReset = new Set();
on("GET", "/admin/v0/usage/upstream-keys", () => {
  if (opt["no-key-usage"]) return refuse(502, "usage_unavailable", "usage store is not reachable");
  const generated = Array.from({ length: 20 }, (_, i) => [(i * 7) % 11, i % 9 === 0 ? 1 : 0]);
  const entries = (group) =>
    Object.fromEntries(
      (group.keys || []).map((k, i) => {
        const history = (IS_CASES && scenarioKeyTraffic(group.name, i)) || generated;
        const recent_requests = history.map(([success, failed], b) => ({ start: bucketStart(19 - b), success, failed }));
        const isWaiting = IS_CASES && !keysReset.has(k.auth_index);
        const cooldowns = isWaiting ? scenarioKeyWaits(group.name, i, Date.now()) : [];
        return [k.auth_index, { success: 120, failed: 3, recent_requests, cooldowns }];
      }),
    );
  const body = {};
  for (const [family, groups] of Object.entries(config["api-keys"] || {})) {
    for (const g of groups) {
      // As the server: Interactions keys are reported under its provider name.
      const named = family === "interactions" ? "gemini-interactions" : family;
      const provider = family === "openai-compatibility" ? String(g.name || "").toLowerCase() : named;
      body[provider] = { ...(body[provider] || {}), ...entries(g) };
    }
  }
  const upstream_keys = Object.entries(body).flatMap(([provider, keys]) =>
    Object.entries(keys).map(([auth_index, counts]) => ({ provider, auth_index, ...counts })),
  );
  return ok({ upstream_keys, links: [] });
});
on("POST", "/admin/v0/usage/upstream-keys/([^/]+)/([^/]+)/cooldown/reset", (ctx) => {
  keysReset.add(ctx.m[2]);
  return ok({ models: [] });
});
const FAILURE = JSON.stringify({ type: "error", error: { type: "api_error", message: "Upstream is overloaded. Try again shortly." } }, null, 2);
on("GET", "/admin/v0/usage/client-keys", () =>
  ok({ client_keys: clientKeyUsage(config.access?.["api-keys"] ?? [], clientKeys.counts), links: [] }),
);
// The keys that the past days were used with: one deleted since keeps its cost, under its own id.
const costKeys = (config.access?.["api-keys"] ?? []).map((entry) => entry["@id"]);
on("GET", "/admin/v0/usage/costs", ({ q }) => {
  try {
    return ok(usageCosts(Object.fromEntries(q), costKeys, priceList(config, startedAt).as_of));
  } catch (error) {
    return refuse(400, "invalid_query", error.message);
  }
});
// A record names the client key that asked by its resource id.
const drainedKey = () => {
  const keys = config.access?.["api-keys"] ?? [];
  return keys.length ? pick(keys)["@id"] : "";
};
/** The name the client asked for: the alias of the provider's model, where it has one. */
const publicRoute = (provider, model) =>
  config.oauth?.["model-alias"]?.[provider]?.find((alias) => alias.name === model)?.alias ?? model;
on("POST", "/admin/v0/usage/queue/drain", (ctx) => {
  const raw = str(ctx.q.get("count"));
  const count = raw ? Number(raw) : 1;
  if (!Number.isInteger(count) || count <= 0) return refuse(400, "invalid_query", "count must be a positive integer");
  const out = [];
  for (let i = 0; i < Math.min(count, int(0, 3)); i++) {
    const a = accounts.length ? pick(accounts) : null;
    const failed = chance(0.08);
    const provider = a?.provider || "claude";
    const model = pick(MODELS[provider] || ["claude-sonnet-4-5"]);
    out.push({
      timestamp: iso(Date.now()),
      request_id: hex(8),
      provider,
      auth_index: a?.auth_index || "",
      api_key: drainedKey(),
      model,
      public_route: publicRoute(provider, model),
      latency_ms: int(300, 9000),
      ttft_ms: int(80, 1500),
      failed,
      ...(failed ? { fail: { status_code: 502, body: FAILURE } } : {}),
      tokens: { input_tokens: int(200, 4000), output_tokens: int(50, 2000) },
    });
  }
  return ok({ records: out });
});

// OAuth
/** How long after its start a device sign-in counts as approved. */
const APPROVED_AFTER_MS = 5_000;
/** Stores the account of a finished sign-in: a signed-out one of the provider, else `octo-new`. */
function storeSignedIn(provider) {
  const isSignedOut = (a) => a.provider === provider && /unauthorized/.test(a.status_message);
  const email = accounts.find(isSignedOut)?.email ?? "octo-new";
  const now = Date.now();
  const [fresh] = scenarioAccounts(now, [[provider, email, "", "fresh", null, null, 0]]);
  let a = accounts.find((x) => x.id === fresh.id);
  if (!a) {
    a = { ...fresh, auth_index: hex(16) };
    accounts.push(a);
    sortAccounts();
  }
  toggle(a, false);
  a.unavailable = false;
  a.verification_url = null;
  a.updated_at = a.last_refresh = iso(now);
  stored(a);
}
on("POST", "/admin/v0/sign-ins", (ctx) => {
  const asked = obj(ctx)?.provider;
  if (typeof asked !== "string") return refuse(400, "invalid_body", "invalid JSON request body");
  const provider = asked.trim().toLowerCase();
  if (!MODELS[provider]) return refuse(404, "provider_not_found", "this server signs in to no such provider");
  const id = randomUUID();
  const session = { provider, status: "pending" };
  sessions.set(id, session);
  if (provider === "copilot") {
    session.approvedAt = Date.now() + APPROVED_AFTER_MS;
    const device = { url: "https://auth.example.invalid/device", user_code: "MOCK-CODE", expires_in: 900 };
    return ok({ id, provider, flow: "device", status: "pending", ...device }, 202);
  }
  const back = encodeURIComponent("http://localhost:1455/auth/callback");
  session.state = hex(16);
  const url = `https://auth.example.invalid/authorize?redirect_uri=${back}&state=${session.state}`;
  return ok({ id, provider, flow: "browser", status: "pending", url }, 202);
});
const noSignIn = () => refuse(404, "not_found", "no such sign-in: it was cancelled, has expired or never was");
on("GET", "/admin/v0/sign-ins/([^/]+)", (ctx) => {
  const s = sessions.get(ctx.m[1]);
  if (!s) return noSignIn();
  if (s.status === "pending" && s.approvedAt <= Date.now()) {
    storeSignedIn(s.provider);
    s.status = "completed";
  }
  return ok({ id: ctx.m[1], provider: s.provider, status: s.status });
});
on("DELETE", "/admin/v0/sign-ins/([^/]+)", (ctx) => (sessions.delete(ctx.m[1]) ? ok({ cancelled: true }) : noSignIn()));
on("POST", "/admin/v0/sign-ins/([^/]+)/callback", (ctx) => {
  const s = sessions.get(ctx.m[1]);
  if (!s) return noSignIn();
  const address = obj(ctx)?.redirect_url;
  const state = URL.canParse(address) ? new URL(address).searchParams.get("state") : null;
  return s.state && state === s.state ? ok() : refuse(404, "not_found", "no sign-in waits for this callback");
});
on("POST", "/admin/v0/credentials/imports", () => refuse(400, "invalid_body", "a form with a file is required"));

// Logs
on("GET", "/admin/v0/logs", (ctx) => {
  if (chance(0.5)) logs.push(logLine());
  if (chance(0.3)) logs.push(logLine());
  const limit = Number(ctx.q.get("limit") || 0);
  if (ctx.q.has("limit") && !(limit > 0)) return refuse(400, "invalid_query", "invalid limit: must be a positive integer");
  const marker = str(ctx.q.get("marker"));
  const at = marker ? Number(marker.replace(/^c/, "")) : NaN;
  const reset = !!marker && !(at >= 0 && at <= logs.length);
  const from = marker && !reset ? at : Math.max(0, logs.length - (limit || logs.length));
  const lines = logs.slice(from);
  const links = [{ rel: "next", href: `logs?marker=c${logs.length}` }];
  return ok({ lines, links, line_count: lines.length, latest_timestamp: Math.floor(Date.now() / 1000), marker_reset: reset });
});
on("DELETE", "/admin/v0/logs", () => {
  logs.length = 0;
  return ok({ success: true, message: "Logs cleared successfully", removed: 1 });
});
on("GET", "/admin/v0/logs/errors", (ctx) => {
  const limit = Number(ctx.q.get("limit") ?? Infinity);
  if (!(limit > 0)) return refuse(400, "invalid_query", "invalid limit: must be greater than zero");
  const marker = ctx.q.get("marker");
  const from = errorLogs.findIndex((f) => f.name === marker) + 1;
  if (marker !== null && !from) return refuse(400, "invalid_query", "invalid marker: no entry has it");
  const files = errorLogs.slice(from, from + limit);
  const more = from + files.length < errorLogs.length;
  const links = more ? [{ rel: "next", href: `errors?limit=${limit}&marker=${files.at(-1).name}` }] : [];
  return ok({ files, links });
});
on("GET", "/admin/v0/logs/errors/([^/]+)", (ctx) => {
  const name = decodeURIComponent(ctx.m[1]);
  if (!errorLogs.some((f) => f.name === name)) return refuse(404, "not_found", "log file not found");
  return text(200, `=== REQUEST INFO ===\nURL: /v1/messages\nMethod: POST\n\n=== RESPONSE ===\nStatus: 502\n`, "text/plain; charset=utf-8", { "Content-Disposition": `attachment; filename="${name}"` });
});
on("GET", "/admin/v0/logs/requests/([^/]+)", (ctx) => {
  const id = decodeURIComponent(ctx.m[1]).trim();
  if (!id) return refuse(400, "invalid_path", "missing request ID");
  return text(200, `=== REQUEST INFO ===\nRequest ID: ${id}\nURL: /v1/messages\nMethod: POST\n\n=== RESPONSE ===\nStatus: 200\n`);
});

// ---------------------------------------------------------------------------------------------
// The proxy's model list for a client key; an unknown, off or expired key gets 401, as from the proxy,
// and with no key stored every caller is served.
function clientModels(req, send) {
  const given = (req.headers.authorization || "").replace(/^Bearer\s+/i, "") || String(req.headers["x-api-key"] || "");
  const keys = config.access?.["api-keys"] || [];
  const type = { "Content-Type": "application/json; charset=utf-8" };
  const entry = given && keys.find((stored) => stored.key === given);
  const refused = keys.length && (entry ? refusalOf(entry) : "invalid api key");
  if (refused) return send(401, type, JSON.stringify({ error: { message: refused, type: "authentication_error" } })), 401;
  const ids = [...new Set(Object.values(MODELS).flat())];
  send(200, type, JSON.stringify({ object: "list", data: ids.map((id) => ({ id, object: "model", created: 0, owned_by: "cooker" })) }));
  return 200;
}

const lookups = createRefusals();
const LOOKUP_REFUSALS = {
  401: "Invalid API key",
  404: "No client keys are configured",
  429: "Too many refused keys from this address; try again later",
};
// A client key asks where it stands.
function keyLookup(req, send) {
  const keys = config.access?.["api-keys"] || [];
  // The demo's page has no socket, and no other address either.
  const from = req.socket?.remoteAddress;
  const held = keys.length ? lookups.held(from) : 0;
  // As the server, a held address is told so before its key is read: a right guess looks like a wrong one.
  const entry = held ? undefined : keys.find((stored) => req.headers.authorization === `Bearer ${stored.key}`);
  const status = !keys.length ? 404 : held ? 429 : entry ? 200 : 401;
  if (status === 401) lookups.count(from);
  const body = entry
    ? keyUsage(entry, clientKeys.counts, config.access["show-account-quota"] === true)
    : { error: { message: LOOKUP_REFUSALS[status] } };
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  send(status, held ? { ...headers, "Retry-After": String(held) } : headers, JSON.stringify(body));
  return status;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://mock");
  const send = (status, headers, body) => {
    res.writeHead(status, { "Content-Length": Buffer.byteLength(body ?? ""), ...headers });
    res.end(body);
  };
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const started = process.hrtime.bigint();
    let status = 404;
    try {
      if (url.pathname === "/healthz") return (status = 200), send(200, { "Content-Type": "application/json" }, '{"status":"ok"}');
      if (url.pathname === "/v1/models" && req.method === "GET") return (status = clientModels(req, send));
      if (url.pathname === "/v1/key/usage" && req.method === "GET") return (status = keyLookup(req, send));
      if (!/^\/admin(\/v0(\/.*)?)?$/.test(url.pathname)) return send(404, {}, "");
      openedAt(req);
      const exposed = req.method !== "OPTIONS" ? [EXPOSED_HEADERS, "X-Ck-Revision, X-Ck-Published-Revision"] : EXPOSED_HEADERS;
      const headers = { "X-Ck-Version": VERSION, "X-Ck-Commit": "0000000", "X-Ck-Build-Date": BUILD_DATE, "Cache-Control": "no-store", "X-Ck-Revision": String(configVersion), "X-Ck-Published-Revision": String(configVersion), "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "*", "Access-Control-Expose-Headers": exposed };
      const versioned = url.pathname.startsWith("/admin/v0/");
      if (versioned) headers["Ck-API-Version"] = API_VERSION;
      if (req.method === "OPTIONS") return (status = 204), send(204, headers, "");
      const named = versioned ? req.headersDistinct["ck-api-version"] : undefined;
      if (named && (named.length > 1 || named[0] !== API_VERSION))
        return (status = 406), send(406, { ...headers, "Content-Type": "application/json; charset=utf-8" }, JSON.stringify(adminError(406, "api.version_mismatch")));
      const auth = req.headers.authorization || "";
      const given = /^bearer /i.test(auth) ? auth.slice(7) : "";
      // The dashboard session, as the server does it (cooker's session handler): the key is
      // exchanged for a random id in `cooker_session` and a token in the body; the cookie counts
      // only beside its own token; sign-out revokes the session on the server.
      const id = sessionId(req);
      const token = req.headers["x-ck-dashboard"];
      const cookie = dashboardSessions.has(id) && dashboardSessions.get(id) === token;
      if (url.pathname === "/admin/v0/session" && ["GET", "POST", "DELETE"].includes(req.method)) {
        const refused = (code, name, detail) => ((status = code), send(code, { ...headers, "Content-Type": "application/json" }, JSON.stringify(adminError(code, name, detail))));
        // Signing out takes any value of the header, so a dashboard that lost its token still can.
        if (req.method === "DELETE" && token === undefined) return refused(403, "forbidden", "session cookie accepted only from the dashboard");
        if (req.method === "GET") return cookie ? ((status = 204), send(204, headers, "")) : refused(401, "unauthorized", "invalid or expired session");
        if (req.method === "DELETE") {
          if (id !== undefined) dashboardSessions.delete(id);
          return (status = 204), send(204, { ...headers, "Set-Cookie": "cooker_session=; Path=/; Max-Age=0" }, "");
        }
        if (!isManagementKey(given)) return refused(401, "unauthorized", given ? "invalid management key" : "missing management key");
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
        } catch {
          return refused(400, "invalid_body", "invalid session request");
        }
        const opened = startSession(body, req);
        return (status = 200), send(200, { ...headers, ...opened.headers, "Content-Type": "application/json" }, JSON.stringify(opened.body));
      }
      // As the server: an unknown route answers 404 before any credential is looked at.
      const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
      if (!route) return (status = 404), send(404, headers, JSON.stringify(adminError(404, "unknown_route")));
      const unauthorized = (message) => send(401, { ...headers, "Content-Type": "application/json; charset=utf-8" }, JSON.stringify(adminError(401, "unauthorized", message)));
      if (!given && !cookie && !route.isPublic) return (status = 401), unauthorized("missing management key");
      if (given && !isManagementKey(given)) return (status = 401), unauthorized("invalid management key");
      const out = route.handler({ req, hasSession: cookie, hasKey: Boolean(given), q: url.searchParams, body: Buffer.concat(chunks), m: route.re.exec(url.pathname) });
      status = out.status;
      if (out.raw !== undefined) {
        const type = out.type === "json" ? "application/json; charset=utf-8" : out.type;
        return send(out.status, { ...headers, "Content-Type": type, ...out.headers }, out.raw);
      }
      return send(out.status, { ...headers, ETag: `"${configVersion}"`, "X-Ck-Revision": String(configVersion), "X-Ck-Published-Revision": String(configVersion), "Content-Type": "application/json; charset=utf-8", ...out.headers }, JSON.stringify(out.body));
    } catch (e) {
      status = 500;
      console.error(e);
      const admin = url.pathname.startsWith("/admin/");
      send(500, {}, JSON.stringify(admin ? adminError(500, "internal_error", String(e)) : { error: "internal_error", message: String(e) }));
    } finally {
      if (!opt.quiet) console.log(`${req.method} ${url.pathname}${url.search} ${status} ${(Number(process.hrtime.bigint() - started) / 1e6).toFixed(1)}ms`);
    }
  });
});
server.listen(Number(opt.port), opt.host, () => {
  const { port } = server.address();
  console.log(`listening http://${opt.host}:${port} accounts=${accounts.length} seed=${opt.seed} key=${KEY}`);
});
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.close(() => process.exit(0)));
