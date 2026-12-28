import type { Cooldown, RequestBucket } from "./credentials.ts";
import { request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

type KeyReport = {
  success: number;
  failed: number;
  recent_requests: RequestBucket[];
  /** What holds the key back now; empty where nothing does. */
  cooldowns: Cooldown[];
};

/** Per provider, then per runtime auth_index. */
export type ApiKeyUsage = Record<string, Record<string, KeyReport>>;

export async function apiKeyUsage(signal?: AbortSignal) {
  const { upstream_keys } = await request<components["schemas"]["UpstreamKeys"]>(
    routes.apiKeyUsage,
    { signal },
  );
  // No prototype: a provider may be named like an Object member, such as `constructor`.
  const usage = Object.create(null) as ApiKeyUsage;
  for (const { provider, auth_index, ...counts } of upstream_keys)
    // The contract types a cooldown's scope and reason as any string.
    (usage[provider] ??= {})[auth_index] = counts as KeyReport;
  return usage;
}

/** Ends the local cooldowns of one upstream key, named as the usage report names it. */
export const resetKeyCooldown = (provider: string, authIndex: string) =>
  request<{ models: string[] }>(routes.resetKeyCooldown, {
    params: { provider, auth_index: authIndex },
  });

/** Tokens and their list price; `cost_usd` leaves out the `unpriced_tokens`. */
export type UsageCost = components["schemas"]["UsageCost"];
export type UsageCosts = components["schemas"]["UsageCosts"];

/** The first and the last day, each `YYYY-MM-DD` on the server's clock. */
export type DaySpan = { from: string; to: string };

/** What each `group` used in `span`, or without one in the server's last 30 days. */
export const usageCosts = (group: string, span: DaySpan | undefined, signal?: AbortSignal) =>
  request<UsageCosts>(routes.usageCosts, { query: { ...span, group }, signal });

/** One finished request. Records also carry the client key, client IP and headers; the server sends more fields. */
export type UsageRecord = {
  timestamp: string;
  latency_ms: number;
  ttft_ms: number;
  failed: boolean;
  fail: { status_code: number; body: string };
  provider: string;
  model: string;
  public_route: string;
  auth_index: string;
  request_id: string;
  tokens: {
    input_tokens: number;
    output_tokens: number;
    reasoning_tokens: number;
    cached_tokens: number;
    total_tokens: number;
  };
};

/**
 * Take up to `count` records off the server's queue. Reading removes them for every reader, so
 * this runs only while the user has the live view on, and it takes no signal: the records of a
 * cancelled read are lost. Records that are not JSON arrive as strings.
 */
export const drainUsageQueue = async (count: number) => {
  const drained = await request<components["schemas"]["DrainedUsage"]>(routes.drainUsageQueue, {
    query: { count },
  });
  return drained.records as (UsageRecord | string)[];
};
