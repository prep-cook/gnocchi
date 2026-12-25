import type { Traffic } from "../../lib/traffic.ts";

/** One ten-minute bar: when it starts, its requests and how many of them failed. */
export type Bucket = { tick: string; total: number; failed: number };

/** The chart's rows, oldest first; none when the server reports no history. */
export const bucketsOf = (traffic: Traffic | null): Bucket[] =>
  traffic?.times.map((time, i) => ({
    // The server writes a bucket as "14:50-15:00".
    tick: time.split("-")[0] ?? "",
    total: traffic.total[i] ?? 0,
    failed: traffic.failed[i] ?? 0,
  })) ?? [];
