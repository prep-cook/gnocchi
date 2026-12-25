import type { Credential } from "../../lib/api/credentials.ts";
import type { ApiKeyUsage } from "../../lib/api/observability.ts";
import { provider, sum, sumBuckets } from "../../lib/credentials.ts";
import { isFailing } from "../../lib/providerGroups.ts";
import {
  axisOf,
  isCounted,
  keysOf,
  reportOf,
  totalTraffic,
  type Traffic,
} from "../../lib/traffic.ts";

export type Source = {
  key: string;
  via: "accounts" | "keys";
  provider: string;
  /** Null when the server reports no history for this source, and then so are the counts. */
  buckets: Traffic | null;
  total: number | null;
  failed: number | null;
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
    const b = isCounted(own, axis) ? totalTraffic([own], axis) : null;
    return {
      key: `${via}:${p}`,
      via,
      provider: p,
      buckets: b,
      total: b && sum(b.total),
      failed: b && sum(b.failed),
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
  ].sort((x, y) => Number(y.isFailing) - Number(x.isFailing) || (y.total ?? -1) - (x.total ?? -1));
}

/** The buckets of the source `key`, or of every source when it is empty or unknown. */
export function trafficOf(rows: Source[], key: string): Traffic | null {
  const one = rows.find((r) => r.key === key);
  if (one) return one.buckets;
  const all = sumBuckets(rows.map((r) => r.buckets));
  return all && { ...all, times: rows.find((r) => r.buckets)?.buckets?.times ?? [] };
}
