// The mock's passkeys: the routes and refusals of cooker's, without looking at a signature. A
// credential is known by its id alone.
import { randomBytes, randomUUID } from "node:crypto";

const LIMIT = 16;
const MAX_ATTEMPTS = 8;
const LIFE_MS = 5 * 60_000;
const SESSION = "/admin/v0/session/passkey";
const PASSKEYS = "/admin/v0/passkeys";

const isAddress = (host) => host.startsWith("[") || /^\d+(\.\d+){3}$/.test(host);

/** Where the page that sent `req` is open: the address a proxy names, or this server's own. */
const addressOf = ({ headers }) =>
  new URL(`${headers["x-forwarded-proto"] ?? "http"}://${headers.host}`);

/** A stored passkey: what the list shows, beside the credential, which it does not. */
const entry = (credential, label, rp_id, days = 0) => {
  const created_at = new Date(Date.now() - days * 86_400_000).toISOString();
  return { credential, passkey: { id: randomUUID(), label, rp_id, created_at, rev: 1 } };
};

/** The setting: `opened` gives it the address of the first request that names a host, unless `isOff`. */
function createAddress({ isOff, hasSome, management }, entries) {
  let isSet = isOff;
  const opened = (req) => {
    const { origin, hostname } = addressOf(req);
    if (!isSet && !isAddress(hostname)) {
      isSet = true;
      management()["passkey-origin"] = origin;
      // Two to look at: one that the demo's browser holds, and one of another host.
      if (hasSome) {
        entries.push(entry("other", "Safari on iPhone", "old.example.invalid", 40));
        entries.push(entry("demo", "Chrome on Windows", hostname, 12));
      }
    }
  };
  const worksAt = ({ req }) => management()["passkey-origin"] === addressOf(req).origin;
  return { opened, worksAt };
}

/** Attempts: each lives five minutes and takes one answer, and an address has eight at most. */
function createAttempts({ ok, refuse, obj }) {
  const open = new Map();
  const start = ({ req }, kind, more, options) => {
    const now = Date.now();
    for (const [id, { ends }] of open) if (ends <= now) open.delete(id);
    // The demo's page has no socket, and no other address either.
    const from = req.socket?.remoteAddress;
    const own = [...open.values()].filter((attempt) => attempt.from === from);
    if (own.length >= MAX_ATTEMPTS) {
      const seconds = Math.max(1, Math.ceil((own[0].ends - now) / 1000));
      const headers = { "Retry-After": String(seconds) };
      return { ...refuse(429, "rate_limited", "too many passkey attempts"), headers };
    }
    const ceremony_id = randomUUID();
    open.set(ceremony_id, { kind, from, ends: now + LIFE_MS, ...more });
    const challenge = randomBytes(32).toString("base64url");
    return ok({ ceremony_id, public_key: { challenge, timeout: LIFE_MS, ...options } });
  };
  const finish = (kind, ctx) => {
    const { ceremony_id, credential } = obj(ctx) ?? {};
    const attempt = open.get(ceremony_id);
    open.delete(ceremony_id);
    if (attempt?.kind !== kind || attempt.ends <= Date.now() || !credential?.id) return null;
    return { ...attempt, credential: credential.id };
  };
  return { start, finish, endAll: () => open.clear() };
}

function addSignIn({ on, obj, startSession, off, refused, worksAt, attempts, entries }) {
  const start = (ctx) => {
    if (!worksAt(ctx)) return off();
    const rpId = addressOf(ctx.req).hostname;
    const options = { rpId, userVerification: "required", allowCredentials: [] };
    return attempts.start(ctx, "sign-in", { terms: obj(ctx) ?? {} }, options);
  };
  const finish = (ctx) => {
    if (!worksAt(ctx)) return off();
    const answer = attempts.finish("sign-in", ctx);
    if (!entries.some((e) => e.credential === answer?.credential)) return refused();
    const headers = { "Set-Cookie": startSession(answer.terms) };
    return { status: 204, raw: "", type: "json", headers };
  };
  on("POST", `${SESSION}/options`, start, true);
  on("POST", `${SESSION}/finish`, finish, true);
}

function addEnrolment(routes) {
  const { on, ok, refuse, obj, off, refused, unproven, worksAt, attempts, entries } = routes;
  const isFull = () => entries.length >= LIMIT;
  const full = () => refuse(409, "passkey_limit", `at most ${LIMIT} passkeys`);
  on("POST", `${PASSKEYS}/register/options`, (ctx) => {
    const problem = unproven(ctx);
    if (problem) return problem;
    if (!worksAt(ctx)) return off();
    const label = String(obj(ctx)?.label ?? "").trim();
    if (!label || [...label].length > 64) return refuse(400, "invalid_value", "label");
    if (isFull()) return full();
    const options = {
      rp: { id: addressOf(ctx.req).hostname, name: "cooker" },
      user: { id: "Y29va2Vy", name: "cooker", displayName: "cooker" },
      pubKeyCredParams: [-7, -257].map((alg) => ({ type: "public-key", alg })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      excludeCredentials: [],
    };
    return attempts.start(ctx, "new", { label }, options);
  });
  on("POST", `${PASSKEYS}/register/finish`, (ctx) => {
    if (!worksAt(ctx)) return off();
    const answer = attempts.finish("new", ctx);
    if (!answer) return refused();
    const { label, credential } = answer;
    if (entries.some((e) => e.credential === credential))
      return refuse(409, "passkey_exists", "this passkey is already here");
    if (isFull()) return full();
    const added = entry(credential, label, addressOf(ctx.req).hostname);
    entries.push(added);
    return ok(added.passkey, 201);
  });
}

function addStored({ on, ok, refuse, unproven, endSessions, attempts, entries }) {
  on("GET", PASSKEYS, () => ok({ passkeys: entries.map((e) => e.passkey), links: [] }));
  on("DELETE", `${PASSKEYS}/([^/]+)`, (ctx) => {
    const problem = unproven(ctx);
    if (problem) return problem;
    const at = entries.findIndex((e) => e.passkey.id === ctx.m[1]);
    if (at < 0) return refuse(404, "not_found", "no such passkey");
    const condition = ctx.req.headers["if-match"];
    if (!condition) return refuse(428, "precondition_required");
    if (condition !== `"${entries[at].passkey.rev}"`) return refuse(412, "precondition_failed");
    entries.splice(at, 1);
    endSessions();
    attempts.endAll();
    return { status: 204, raw: "", type: "json" };
  });
}

/** Adds the routes; what it returns has to see every request before it is answered. */
export function addPasskeyRoutes(server) {
  const { on, ok, refuse, version } = server;
  const entries = [];
  const { opened, worksAt } = createAddress(server, entries);
  const routes = {
    ...server,
    entries,
    worksAt,
    attempts: createAttempts(server),
    off: () => refuse(404, "passkeys_disabled", "passkeys do not work at this address"),
    refused: () => refuse(401, "passkey_refused", "the passkey was not accepted"),
    /** The refusal of a write without the session, or without the key beside it. */
    unproven: ({ hasSession, hasKey }) => {
      if (!hasSession) return refuse(401, "unauthorized", "invalid or expired session");
      return hasKey ? null : refuse(401, "unauthorized", "missing management key");
    },
  };
  const versions = [{ id: "v0", status: "EXPERIMENTAL", version, links: [] }];
  on("GET", "/admin", (ctx) => ok({ versions, passkeys: worksAt(ctx) }), true);
  addSignIn(routes);
  addEnrolment(routes);
  addStored(routes);
  return opened;
}
