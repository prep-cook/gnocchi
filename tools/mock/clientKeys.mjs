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
  if (limit && !(Number.isInteger(limit.tokens) && limit.tokens > 0))
    throw invalid("/limit/tokens", "tokens must be a positive integer");
  if (limit && !PERIODS.includes(limit.reset))
    throw invalid("/limit/reset", "reset must be never, day, week or month");
  if (expires !== undefined && Number.isNaN(Date.parse(expires)))
    throw invalid("/expires-at", "expires-at must be a time");
  checkRequestLimits(spec, invalid);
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

function stateOf(entry, used, now) {
  if (entry.disabled) return "disabled";
  if (isPast(entry, now)) return "expired";
  return entry.limit && used >= entry.limit.tokens ? "limit_reached" : "ready";
}

/** `GET /admin/v0/usage/client-keys` for the stored `entries`; `used` holds the tokens by id. */
export function clientKeyUsage(entries, used, now = Date.now()) {
  return entries.map((entry) => {
    const counted = entry.limit ? (used.get(entry["@id"]) ?? 0) : null;
    return {
      id: entry["@id"],
      used: counted,
      limit: entry.limit?.tokens ?? null,
      resets_at: entry.limit ? nextReset(entry.limit.reset, now) : null,
      state: stateOf(entry, counted, now),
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

/** `GET /v1/key/usage` for the stored `entry`; `showsAccounts` is the server's setting. */
export function keyUsage(entry, used, showsAccounts, now = Date.now()) {
  const [standing] = clientKeyUsage([entry], used, now);
  const { limit } = entry;
  return {
    state: standing.state,
    limit: limit
      ? {
          tokens: limit.tokens,
          used: standing.used,
          remaining: Math.max(0, limit.tokens - standing.used),
          reset: limit.reset,
          resets_at: standing.resets_at,
        }
      : null,
    expires_at: entry["expires-at"] ?? null,
    ...(showsAccounts && { accounts: accountQuota(now) }),
  };
}
