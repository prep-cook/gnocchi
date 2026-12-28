// The mock's client keys: what the server refuses in one, and where each stands.

const PERIODS = ["never", "day", "week", "month"];

const refusal = (status, code, pointer, detail) =>
  Object.assign(new Error(detail), { status, code, pointer });

/** Throws what the server answers to a `spec` it would not store; `others` are the other keys. */
export function checkClientKey(spec, others) {
  const { key, limit, "expires-at": expires } = spec ?? {};
  if (typeof key !== "string" || !key.trim() || /\s/.test(key))
    throw refusal(400, "invalid_value", "/key", "a client key is a string without spaces");
  if (others.some((other) => other.key === key))
    throw refusal(
      409,
      "duplicate_key",
      "/key",
      "another client key entry holds the value at the pointer",
    );
  const invalid = (pointer, detail) => refusal(422, "invalid_config", pointer, detail);
  if (limit) checkLimit(limit, invalid);
  if (expires !== undefined && Number.isNaN(Date.parse(expires)))
    throw invalid("/expires-at", "expires-at must be a time");
  checkRequestLimits(spec, invalid);
}

function checkLimit({ tokens, usd, reset }, invalid) {
  if (tokens !== undefined && usd !== undefined)
    throw invalid("/limit/usd", "usd cannot be set with tokens");
  // One without either is refused for its tokens, as in the server.
  if (usd === undefined && !(Number.isInteger(tokens) && tokens > 0))
    throw invalid("/limit/tokens", "tokens must be a positive integer");
  const isAmount = (value) => value > 0 && value <= 1e6 && Number(value.toFixed(6)) === value;
  if (usd !== undefined && !(typeof usd === "number" && isAmount(usd)))
    throw invalid("/limit/usd", "usd must be above 0, up to 1000000, with at most 6 decimals");
  if (!PERIODS.includes(reset))
    throw invalid("/limit/reset", "reset must be never, day, week or month");
}

function checkRequestLimits(spec, invalid) {
  const { models } = spec;
  const named = (model) => typeof model === "string" && model.trim();
  if (models !== undefined && !(Array.isArray(models) && models.length && models.every(named)))
    throw invalid("/models", "models must list at least one model");
  for (const field of ["max-concurrent-requests", "requests-per-minute"])
    if (spec[field] !== undefined && !(Number.isInteger(spec[field]) && spec[field] > 0))
      throw invalid(`/${field}`, `${field} must be a positive integer`);
}

/** The start of the next day, week (from Monday) or month; null for a period that is never. */
function nextReset(period, now) {
  if (!period || period === "never") return null;
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  if (period === "month") date.setMonth(date.getMonth() + 1, 1);
  else date.setDate(date.getDate() + (period === "week" ? 7 - ((date.getDay() + 6) % 7) : 1));
  return date.toISOString();
}

const isPast = (entry, now) => !!entry["expires-at"] && Date.parse(entry["expires-at"]) <= now;

/** Why the server answers 401 to a stored key; null for one it serves. */
export function refusalOf(entry, now = Date.now()) {
  if (entry.disabled) return "API key is disabled";
  return isPast(entry, now) ? "API key has expired" : null;
}

/** What a count belongs to: with another kind of limit or another period it starts anew. */
export const countOf = ({ usd, reset }) => `${usd === undefined ? "tokens" : "usd"} ${reset}`;

/** Drops, at a write of `entries`, each of the `counts` that starts anew or has no limit left. */
export function dropCounts(entries, counts) {
  const limits = new Map(entries.map((entry) => [entry["@id"], entry.limit]));
  for (const [id, { of }] of counts) {
    const limit = limits.get(id);
    if (!limit || countOf(limit) !== of) counts.delete(id);
  }
}

function stateOf(entry, used, now) {
  if (entry.disabled) return "disabled";
  if (isPast(entry, now)) return "expired";
  const { limit } = entry;
  return limit && used >= (limit.usd ?? limit.tokens) ? "limit_reached" : "ready";
}

/**
 * `GET /admin/v0/usage/client-keys` for the stored `entries`; `counts` holds by id what each used,
 * in tokens or dollars, and of which count.
 */
export function clientKeyUsage(entries, counts, now = Date.now()) {
  return entries.map((entry) => {
    const { limit } = entry;
    const used = counts.get(entry["@id"])?.used ?? 0;
    return {
      id: entry["@id"],
      tokens: limit?.tokens === undefined ? null : { used, limit: limit.tokens },
      cost_usd:
        limit?.usd === undefined ? null : { used: used.toFixed(9), limit: limit.usd.toFixed(9) },
      resets_at: limit ? nextReset(limit.reset, now) : null,
      state: stateOf(entry, used, now),
    };
  });
}

const HOUR = 3_600_000;

/** What the mock's signed-in accounts have left, by provider. */
function accountQuota(now) {
  const at = (ms) => new Date(now + ms).toISOString();
  const window = (seconds, remaining_percent, ms) => ({
    seconds,
    remaining_percent,
    resets_at: at(ms),
  });
  const claude = [window(18_000, 62, 2 * HOUR), window(604_800, 38, 72 * HOUR)];
  return [
    { provider: "claude", windows: claude, observed_at: at(-180_000) },
    { provider: "codex", windows: [window(18_000, 91, 4 * HOUR)], observed_at: at(-60_000) },
  ];
}

const WINDOW_MS = 60_000;
const MAX_REFUSED = 10;

/** The refused lookups of each address within a minute of its first, as the server counts them. */
export function createRefusals() {
  const counted = new Map();
  return {
    /** The seconds for which `from` still gets no answer; 0 while it gets one. */
    held: (from, now = Date.now()) => {
      const { since, refused } = counted.get(from) ?? { since: now, refused: 0 };
      return refused < MAX_REFUSED ? 0 : Math.max(0, Math.ceil((since + WINDOW_MS - now) / 1000));
    },
    count: (from, now = Date.now()) => {
      const known = counted.get(from);
      if (known && now - known.since < WINDOW_MS) known.refused += 1;
      else counted.set(from, { since: now, refused: 1 });
    },
  };
}

/** `GET /v1/key/usage` for the stored `entry`; `showsAccounts` is the server's setting. */
export function keyUsage(entry, counts, showsAccounts, now = Date.now()) {
  const [{ state, tokens, cost_usd, resets_at }] = clientKeyUsage([entry], counts, now);
  return {
    state,
    tokens,
    cost_usd,
    resets_at,
    expires_at: entry["expires-at"] ?? null,
    ...(showsAccounts && { accounts: accountQuota(now) }),
  };
}
