// The requests of the last 200 minutes from the two reads that report them, the accounts' and the
// provider keys', on one row of ten-minute buckets: what Overview and Usage add up.
import type { RequestBucket } from "./api/credentials.ts";
import type { ApiKeyUsage } from "./api/observability.ts";
import { sum, type Buckets } from "./credentials.ts";

const BUCKET_MS = 600_000;
export const bucketMinutes = BUCKET_MS / 60_000;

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
export type Traffic = Buckets & { times: string[] };

/** The buckets that reports are added up on, and when the last answer of all was received. */
type Axis = { at: number; times: string[] };

/**
 * The buckets of the report received last, of those not older than what they cover; without any
 * there are none. The age counts from the last answer, even one without a history.
 */
export function axisOf(reports: Report[]): Axis {
  const at = Math.max(0, ...reports.map((r) => r.at));
  const spanOf = (r: Report) => Math.max(0, ...r.histories.map((h) => h.length)) * BUCKET_MS;
  const known = reports.filter((r) => at - r.at < spanOf(r));
  if (!known.length) return { at, times: [] };
  const last = known.reduce((a, b) => (b.at > a.at ? b : a));
  const longest = last.histories.reduce((a, b) => (b.length > a.length ? b : a));
  return { at, times: longest.map((b) => b.time) };
}

/** Whether an answer received at `answered` is younger than what the buckets of `axis` cover. */
export const isRecent = (answered: number, { at, times }: Axis) =>
  at - answered < times.length * BUCKET_MS;

/**
 * Whether a report adds to the numbers on `axis`: it has one of its buckets, and is not so old that
 * the same span is another day's.
 */
export const isCounted = (report: Report, axis: Axis) =>
  isRecent(report.at, axis) &&
  report.histories.some((history) => history.some((bucket) => axis.times.includes(bucket.time)));

/**
 * The reports together, on the buckets of the one received last or on `axis`; null when none has a
 * history. They add up by the bucket's span ("14:50-15:00"), because one read has the new bucket
 * before the other. A span comes back after a day, so a report older than what the buckets cover
 * adds nothing.
 */
export function totalTraffic(reports: Report[], axis = axisOf(reports)): Traffic | null {
  if (!reports.some((r) => r.histories.length)) return null;
  const { times } = axis;
  const place = new Map(times.map((time, i) => [time, i]));
  const total = times.map(() => 0);
  const failed = times.map(() => 0);
  const recent = reports.filter((r) => isCounted(r, axis));
  for (const bucket of recent.flatMap((r) => r.histories.flat())) {
    const i = place.get(bucket.time);
    if (i === undefined) continue;
    total[i] += (bucket.success || 0) + (bucket.failed || 0);
    failed[i] += bucket.failed || 0;
  }
  return { total, failed, times };
}

/**
 * The minutes the buckets cover; 0 without any, which also says that there is no history to add up,
 * as distinct from one with no requests.
 */
export const periodMinutes = (traffic: Traffic | null | undefined) =>
  ((traffic?.times.length ?? 0) * BUCKET_MS) / 60_000;

/** `size` buckets made one, counted back from the last, so only the first may cover less. */
export function merged({ times, total, failed }: Traffic, size: number): Traffic {
  const ends = times.map((_, i) => i + 1).filter((end) => (times.length - end) % size === 0);
  const part = <T>(list: T[], end: number) => list.slice(Math.max(0, end - size), end);
  return {
    times: ends.map((end) => {
      const spans = part(times, end);
      return `${spans[0].split("-")[0]}-${spans.at(-1)!.split("-")[1]}`;
    }),
    total: ends.map((end) => sum(part(total, end))),
    failed: ends.map((end) => sum(part(failed, end))),
  };
}

/** Requests, failures and the failed share in the buckets; a null share without requests. */
export function failures(b: Buckets) {
  const total = sum(b.total);
  const failed = sum(b.failed);
  return { total, failed, share: total ? failed / total : null };
}
