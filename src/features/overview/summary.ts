import type { Config } from "../../lib/api/config.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import type { ApiKeyUsage } from "../../lib/api/observability.ts";
import type { Row } from "../../lib/accountRows.ts";
import { sum } from "../../lib/credentials.ts";
import { countKeys, entriesOf, type Family } from "../../lib/providerGroups.ts";
import { keysOf } from "../../lib/traffic.ts";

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

/** The families with keys. */
export function keyFamiliesOf(config: Config, usage: ApiKeyUsage | null): KeyFamily[] {
  return entriesOf(config, usage ?? undefined, String)
    .map(([family, entries]) => ({ family, ...countKeys(entries) }))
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
