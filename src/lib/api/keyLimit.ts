// The limit of a client key and its count: tokens or US dollars, never both.
import type { components } from "./openapi.gen.ts";

/** When a limit starts anew: never, or each day, week or month. */
export type Reset = "never" | "day" | "week" | "month";

/** What a limit counts, by the name of its member. */
export type Counted = "tokens" | "usd";

export type KeyLimit = { reset: Reset } & (
  { tokens: number; usd?: undefined } | { usd: number; tokens?: undefined }
);

/** Without a limit, a key is not counted and `tokens` and `cost_usd` are both null. */
export type KeyCount = Required<components["schemas"]["KeyCounts"]>;

/** Where one key stands: what it used of its limit, and whether the server serves it. */
export type ClientKeyUsage = Required<components["schemas"]["ClientKeyUsage"]>;
