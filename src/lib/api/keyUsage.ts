// Where a client key stands, asked with that key alone.
import { ApiError, base, ConnectionError } from "./client.ts";
import type { Reset } from "./clientKeys.ts";
import { publicRoutes } from "./routes.ts";

const STATES = ["ready", "limit_reached", "expired", "disabled"] as const;

export type KeyUsage = {
  state: (typeof STATES)[number];
  limit: {
    tokens: number;
    used: number;
    remaining: number;
    reset: Reset;
    resets_at: string | null;
  } | null;
  expires_at: string | null;
  /** Only while the server is set to show it: what each provider's accounts have left together. */
  accounts?: {
    provider: string;
    windows: { seconds: number; remaining_percent: number; resets_at: string }[];
    observed_at: string;
  }[];
};

/** Whatever answers at this address may send 200 with anything; these are the parts relied on. */
function isKeyUsage(body: unknown): body is KeyUsage {
  const { state, limit, accounts } = (body ?? {}) as Partial<Record<keyof KeyUsage, unknown>>;
  const counts = limit as Partial<Record<string, unknown>> | null | undefined;
  const isLimit =
    limit === null ||
    ["tokens", "used", "remaining"].every((name) => typeof counts?.[name] === "number");
  const isList =
    accounts === undefined ||
    (Array.isArray(accounts) &&
      accounts.every((each: { windows?: unknown } | null) => Array.isArray(each?.windows)));
  return (STATES as readonly unknown[]).includes(state) && isLimit && isList;
}

/**
 * The key goes in the header and nothing else goes along: no cookie and no dashboard header, so
 * the request is no part of a session. Errors are ApiError or ConnectionError.
 */
export async function lookUpKey(key: string, signal?: AbortSignal): Promise<KeyUsage> {
  const route = publicRoutes.keyUsage;
  // A header carries no other characters, so no server can know such a key.
  if (/[^\x20-\x7e]/.test(key)) throw new ApiError("", 401, "", route);
  const timeout = AbortSignal.timeout(30_000);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${base}${route.path}`, {
      method: route.method,
      headers: { Authorization: `Bearer ${key}` },
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.ok) body = await response.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ConnectionError(timeout.aborted ? "timeout" : "unreachable");
  }
  if (response.ok) {
    if (isKeyUsage(body)) return body;
    throw new ConnectionError("unreachable");
  }
  const retryAfter = Number(response.headers.get("retry-after")) || undefined;
  throw new ApiError(`HTTP ${response.status}`, response.status, "", route, { retryAfter });
}
