import type { Config } from "../../lib/api/config.ts";
import type { Credential, RequestBucket } from "../../lib/api/credentials.ts";
import type { ApiKeyUsage } from "../../lib/api/observability.ts";
import type { Row } from "../../lib/accountRows.ts";
import { sum, type Buckets } from "../../lib/credentials.ts";
import { countKeys, entriesOf, type Family } from "../../lib/providerGroups.ts";

/** What the page warns of beside the accounts: an open server, and provider keys that fail. */
export type Notice = { kind: "noKeys" } | { kind: "keysFailing"; count: number };

/** `clientKeys` and `failing` (provider keys) are undefined while unknown: no notice then. */
export function noticesOf(clientKeys: number | undefined, failing: number | undefined): Notice[] {
  return [
    ...(clientKeys === 0 ? [{ kind: "noKeys" as const }] : []),
    ...(failing ? [{ kind: "keysFailing" as const, count: failing }] : []),
  ];
}

/** How many of a provider's accounts can serve. */
export type Provider = { provider: string; ready: number; total: number };

/** The providers with accounts, the one with the most first. */
export function providersOf(rows: Row[]): Provider[] {
  const all = new Map<string, Provider>();
  for (const { provider, view } of rows) {
    const entry = all.get(provider) ?? { provider, ready: 0, total: 0 };
    entry.total++;
    if (view.ready) entry.ready++;
    all.set(provider, entry);
  }
  return [...all.values()].sort(
    (a, b) => b.total - a.total || a.provider.localeCompare(b.provider),
  );
}

/** A family's provider keys; `ready` is null while no usage report says what they do. */
export type KeyFamily = { family: Family; total: number; ready: number | null; failing: number };

/** The families with keys. Without a report every usable key would count as ready. */
export function keyFamiliesOf(config: Config, usage: ApiKeyUsage | null): KeyFamily[] {
  return entriesOf(config, usage ?? undefined, String)
    .map(([family, entries]) => {
      const { total, ready, failing } = countKeys(entries);
      return { family, total, ready: usage || !ready ? ready : null, failing };
    })
    .filter((family) => family.total > 0);
}

/** All families together; `ready` is null when it is unknown for one of them. */
export function keyTotals(families: KeyFamily[]) {
  const ready = families.flatMap((f) => (f.ready === null ? [] : [f.ready]));
  return {
    total: sum(families.map((f) => f.total)),
    ready: ready.length < families.length ? null : sum(ready),
    failing: sum(families.map((f) => f.failing)),
  };
}

/** The first `count` rows, and any `held` one (by id) past them. */
export const firstRows = (rows: Row[], count: number, held: readonly string[]) =>
  rows.filter((r, i) => i < count || held.includes(r.id));

const BUCKET_MS = 600_000;

/** One read's answer: when it was received, and the request history of each source in it. */
type Report = { at: number; histories: RequestBucket[][] };
/** The report of the accounts or of the provider keys; a source without a history has no part. */
export const reportOf = (at: number, sources: { recent_requests?: RequestBucket[] }[]): Report => ({
  at,
  histories: sources.flatMap((s) => (Array.isArray(s.recent_requests) ? [s.recent_requests] : [])),
});

/** The key usage as a list of its keys. */
export const keysOf = (usage: ApiKeyUsage | null) =>
  Object.values(usage ?? {}).flatMap((perKey) => Object.values(perKey));

/** Requests per ten-minute bucket, oldest first, with each one's span as the server writes it. */
type Traffic = Buckets & { times: string[] };

/**
 * The reports together, on the buckets of the one received last; null when none has a history.
 * They add up by the bucket's span ("14:50-15:00"), because one read has the new bucket before the
 * other. A span comes back after a day, so a report older than what it covers adds nothing.
 */
export function totalTraffic(reports: Report[]): Traffic | null {
  if (!reports.some((r) => r.histories.length)) return null;
  // Counted from the last answer of all, even one without a history.
  const latest = Math.max(...reports.map((r) => r.at));
  const spanOf = (r: Report) => Math.max(0, ...r.histories.map((h) => h.length)) * BUCKET_MS;
  const known = reports.filter((r) => latest - r.at < spanOf(r));
  if (!known.length) return { total: [], failed: [], times: [] };
  const last = known.reduce((a, b) => (b.at > a.at ? b : a));
  const axis = last.histories.reduce((a, b) => (b.length > a.length ? b : a));
  const times = axis.map((b) => b.time);
  const place = new Map(times.map((time, i) => [time, i]));
  const total = times.map(() => 0);
  const failed = times.map(() => 0);
  for (const bucket of known.flatMap((r) => r.histories.flat())) {
    const i = place.get(bucket.time);
    if (i === undefined) continue;
    total[i] += (bucket.success || 0) + (bucket.failed || 0);
    failed[i] += bucket.failed || 0;
  }
  return { total, failed, times };
}

/** Requests, failures and the failed share in the buckets; a null share without requests. */
export function failures(b: Buckets) {
  const total = sum(b.total);
  const failed = sum(b.failed);
  return { total, failed, share: total ? failed / total : null };
}

/** What the server can send requests with: signed-in accounts and provider keys. */
export type Serving = { count: number; hasTraffic: boolean };

/** Undefined until the accounts and the config, which holds the keys, have both been read. */
export function servingOf(
  files: Credential[] | undefined,
  providerKeys: number | undefined,
  usage: ApiKeyUsage | null | undefined,
): Serving | undefined {
  if (!files || providerKeys === undefined) return undefined;
  const all = [...files, ...keysOf(usage ?? null)];
  return {
    count: files.length + providerKeys,
    hasTraffic: all.some((one) => one.success > 0 || one.failed > 0),
  };
}
