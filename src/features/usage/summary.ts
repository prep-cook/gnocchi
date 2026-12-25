import type { Credential } from "../../lib/api/credentials.ts";
import type { ApiKeyUsage, UsageRecord } from "../../lib/api/observability.ts";
import { provider, sum, sumBuckets, type Buckets } from "../../lib/credentials.ts";
import { isFailing } from "../../lib/providerGroups.ts";
import {
  axisOf,
  isCounted,
  keysOf,
  reportOf,
  totalTraffic,
  type Traffic,
} from "../../lib/traffic.ts";
import { cleanEvent, type UsageEvent } from "../../lib/usage.ts";

export type Source = {
  key: string;
  via: "accounts" | "keys";
  provider: string;
  /** Null when the server reports no history for this source. */
  buckets: Traffic | null;
  total: number;
  failed: number;
  /** Whether half or more of its requests failed. */
  isFailing: boolean;
};

function byProvider(files: Credential[]) {
  const groups = new Map<string, Credential[]>();
  for (const file of files) {
    const group = groups.get(provider(file));
    if (group) group.push(file);
    else groups.set(provider(file), [file]);
  }
  return [...groups];
}

type ReadTimes = { files: number; usage: number };

/** Both answers as reports, and the buckets they share. `at` is when each was received. */
function reportsOf(files: Credential[] | null, usage: ApiKeyUsage | null, at: ReadTimes) {
  const accounts = reportOf(at.files, files ?? []);
  const keys = reportOf(at.usage, keysOf(usage));
  return { accounts, keys, axis: axisOf([accounts, keys]) };
}

/** Whether the provider keys' answer is in the numbers, as Overview decides it. */
export function areKeysCounted(...reads: Parameters<typeof reportsOf>) {
  const { keys, axis } = reportsOf(...reads);
  return isCounted(keys, axis);
}

/**
 * One row per provider through accounts and per provider through provider keys, all on the same
 * buckets: those where half or more of the requests failed first, then the busiest first. A read
 * without an answer (null) contributes no rows, nor does a kept answer that is not counted.
 */
export function sources(
  files: Credential[] | null,
  usage: ApiKeyUsage | null,
  at: ReadTimes,
): Source[] {
  const { accounts, keys, axis } = reportsOf(files, usage, at);
  // An answer whose histories are empty has nothing to leave out.
  const isPast = (r: typeof keys) =>
    r.at < axis.at && r.histories.some((h) => h.length > 0) && !isCounted(r, axis);
  const source = (via: Source["via"], p: string, own: ReturnType<typeof reportOf>): Source => {
    const b = totalTraffic([own], axis);
    return {
      key: `${via}:${p}`,
      via,
      provider: p,
      buckets: b,
      total: b ? sum(b.total) : 0,
      failed: b ? sum(b.failed) : 0,
      isFailing: isFailing(b),
    };
  };
  const ownFiles = isPast(accounts) ? [] : (files ?? []);
  const ownKeys: ApiKeyUsage = isPast(keys) ? {} : (usage ?? {});
  return [
    ...byProvider(ownFiles).map(([p, own]) => source("accounts", p, reportOf(at.files, own))),
    ...Object.entries(ownKeys).map(([p, perKey]) =>
      source("keys", p, reportOf(at.usage, Object.values(perKey))),
    ),
  ].sort((x, y) => Number(y.isFailing) - Number(x.isFailing) || y.total - x.total);
}

/** The buckets of the source `key`, or of every source when it is empty or unknown. */
export function trafficOf(rows: Source[], key: string): Traffic | null {
  const one = rows.find((r) => r.key === key);
  if (one) return one.buckets;
  const all = sumBuckets(rows.map((r) => r.buckets));
  return all && { ...all, times: rows.find((r) => r.buckets)?.buckets?.times ?? [] };
}

/**
 * The facts the written conclusions name: the busiest bucket and the one with the most failures
 * (null without any), or the source with the most requests and the one failing most often.
 */
export function peaks(b: Buckets) {
  const top = (v: number[]) => {
    const max = Math.max(0, ...v);
    return max > 0 ? { at: v.indexOf(max), count: max } : null;
  };
  return {
    total: sum(b.total),
    failed: sum(b.failed),
    busiest: top(b.total),
    worst: top(b.failed),
  };
}

export function leaders(rows: Source[]) {
  const all = rows.reduce((n, r) => n + r.total, 0);
  const served = rows.filter((r) => r.total > 0);
  if (!served.length) return null;
  const share = (r: Source) => r.failed / r.total;
  const busiest = served.reduce((a, b) => (b.total > a.total ? b : a));
  const worst = served.reduce((a, b) => (share(b) > share(a) ? b : a));
  return {
    busiest,
    busiestShare: busiest.total / all,
    worst: worst.failed > 0 ? worst : null,
    worstShare: share(worst),
  };
}

const HOUR_MS = 3_600_000;
const KEPT = 2_000;

/** The events of the last hour; the tab keeps nothing older, drained or not. */
export const recent = (events: UsageEvent[], now: number) =>
  events.filter((e) => e.at > now - HOUR_MS);

/** The tab's events after one drain: records that are not JSON are dropped, then the last hour, at most 2,000. */
export function addBatch(
  events: UsageEvent[],
  batch: (UsageRecord | string)[],
  now: number,
): UsageEvent[] {
  const added = batch.filter((r): r is UsageRecord => !!r && typeof r === "object").map(cleanEvent);
  return recent([...events, ...added], now).slice(-KEPT);
}
