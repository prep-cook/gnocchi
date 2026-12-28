import { BUCKET_MS, type Traffic } from "../../lib/traffic.ts";

/** One ten-minute bar: its start in UTC and as `tick` shows it, its requests and the failed ones. */
export type Bucket = { start: string; tick: string; total: number; failed: number };

/** A time of day on the browser's clock: "14:50". */
export const clockTime = (at: string | number) => new Date(at).toTimeString().slice(0, 5);

/** The ten minutes from `start` on: "14:50-15:00". */
export const bucketSpan = (start: string) =>
  `${clockTime(start)}-${clockTime(Date.parse(start) + BUCKET_MS)}`;

/** The chart's rows, oldest first; none when the server reports no history. */
export const bucketsOf = (traffic: Traffic | null): Bucket[] =>
  traffic?.times.map((start, i) => ({
    start,
    tick: clockTime(start),
    total: traffic.total[i] ?? 0,
    failed: traffic.failed[i] ?? 0,
  })) ?? [];
