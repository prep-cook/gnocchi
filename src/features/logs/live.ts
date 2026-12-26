import type { UsageRecord } from "../../lib/api/observability.ts";
import { cleanEvent, type UsageEvent } from "../../lib/usage.ts";

/** One request taken off the usage queue; `seq` tells apart those without a request ID. */
export type LiveRequest = UsageEvent & { seq: number };

const HOUR_MS = 3_600_000;
const KEPT = 2_000;

/** The requests of the last hour; the tab keeps nothing older. */
export const recent = (requests: LiveRequest[], now: number) =>
  requests.filter((r) => r.at > now - HOUR_MS);

/** The tab's requests after one drain: records that are not JSON are dropped, the newest are kept. */
export function addBatch(
  requests: LiveRequest[],
  batch: (UsageRecord | string)[],
  now: number,
): LiveRequest[] {
  const next = (requests[requests.length - 1]?.seq ?? 0) + 1;
  const added = batch
    .filter((r): r is UsageRecord => !!r && typeof r === "object")
    .map((r, i) => ({ ...cleanEvent(r), seq: next + i }));
  return recent([...requests, ...added], now).slice(-KEPT);
}

/** What a request is opened by: its ID, or its place where the server gave none. */
export const argOf = (request: LiveRequest) => request.id || `~${request.seq}`;

/**
 * The requests whose model or ID contains `term`, ignoring case; only the failed ones if asked, and
 * with `keys` only those sent with one of these keys, by their `auth_index`.
 */
export function matching(
  requests: LiveRequest[],
  term: string,
  onlyFailed: boolean,
  keys?: ReadonlySet<string>,
) {
  const needle = term.trim().toLowerCase();
  return requests.filter(
    (r) =>
      (!onlyFailed || r.failed) &&
      (!keys || keys.has(r.auth)) &&
      `${r.model} ${r.id}`.toLowerCase().includes(needle),
  );
}

/**
 * Whether to read the usage queue now. Reading removes the records for every other reader, so only
 * after the operator started it, while its tab is the open one and the browser tab is shown.
 */
export const drains = (at: { isLive: boolean; isOpenTab: boolean; isVisible: boolean }) =>
  at.isLive && at.isOpenTab && at.isVisible;
