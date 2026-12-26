// What Overview says of each provider and of what comes back by itself, from what has been read.
import type { ProviderCard } from "../../../features/accounts";
import type { Row } from "../../../lib/accountRows.ts";
import type { ApiKeyUsage } from "../../../lib/api/observability.ts";
import { label, sum } from "../../../lib/credentials.ts";
import { familyOfUsage, type Entry } from "../../../lib/providerGroups.ts";
import {
  axisOf,
  failures,
  isStale,
  keysOf,
  periodMinutes,
  reportOf,
  totalTraffic,
  type Traffic,
} from "../../../lib/traffic.ts";

/** What comes next at `at`: an account that waits is usable again, or else a quota resets. */
export type Next = { at: number; isRecovery: boolean };

/** The requests of the minutes the buckets cover, and the buckets. */
export type Requests = { minutes: number; total: number; failed: number; buckets: Traffic };

export type Provider = {
  id: string;
  name: string;
  total: number;
  /** Accounts and key groups that serve now; null while the report on key groups is unread. */
  ready: number | null;
  /** Mean percent left over the accounts with a current limit; null without one. */
  left: number | null;
  next: Next | null;
  /** Null when no history is known. */
  requests: Requests | null;
};

/** Leaves out the accounts that are switched off, unread, or whose numbers no longer change. */
export function leftOf(rows: Row[]) {
  const known = rows.flatMap(({ view }) =>
    view.left !== null && view.staleAt === null && view.state.state !== "disabled"
      ? [view.left]
      : [],
  );
  return known.length ? Math.round(sum(known) / known.length) : null;
}

const soonest = (times: number[], now: number) =>
  times.reduce((best, at) => (at > now && at < best ? at : best), Infinity);

/** The accounts that come back by themselves, the soonest first. */
export const backSoon = (rows: Row[], now: number) =>
  rows
    .flatMap((row) => {
      const at = row.view.state.until ?? 0;
      return at > now ? [{ row, at }] : [];
    })
    .sort((a, b) => a.at - b.at);

/** The soonest recovery; where nothing waits, the soonest quota reset. */
export function nextOf(rows: Row[], now: number): Next | null {
  const back = soonest(
    rows.map((r) => r.view.state.until ?? 0),
    now,
  );
  if (back < Infinity) return { at: back, isRecovery: true };
  const on = rows.filter((r) => r.view.state.state !== "disabled");
  const reset = soonest(
    on.map((r) => r.view.resets),
    now,
  );
  return reset < Infinity ? { at: reset, isRecovery: false } : null;
}

function requestsOf(traffic: Traffic | null): Requests | null {
  const minutes = periodMinutes(traffic);
  if (!traffic || !minutes) return null;
  const { total, failed } = failures(traffic);
  return { minutes, total, failed, buckets: traffic };
}

type Reads = {
  rows: Row[];
  /** Undefined while the report on the provider keys is unread. */
  usage: ApiKeyUsage | undefined;
  /** The stored key groups, which say whose a reported key is. */
  entries: Entry[];
  /** When each read was answered. */
  now: number;
  usageAt: number;
};

/** The cards, each with its quota, what comes next and its requests, on one row of buckets. */
export function providersOf(
  cards: ProviderCard[],
  { rows, usage, entries, now, usageAt }: Reads,
): Provider[] {
  const own = new Map<string, Row[]>();
  for (const row of rows) {
    const list = own.get(row.provider);
    if (list) list.push(row);
    else own.set(row.provider, [row]);
  }
  const keys = new Map<string, Parameters<typeof reportOf>[1]>();
  // A compatible group is reported under its own name, which may be a native provider's.
  const compatible = new Set(
    entries
      .filter((e) => e.family === "openai-compatibility")
      .flatMap((e) => e.keys.map((k) => k.key.auth_index)),
  );
  for (const [name, perKey] of Object.entries(usage ?? {})) {
    for (const [index, counts] of Object.entries(perKey)) {
      const id = compatible.has(index) ? "openai-compatibility" : familyOfUsage(name);
      keys.set(id, [...(keys.get(id) ?? []), counts]);
    }
  }
  const axis = axisOf([
    reportOf(
      now,
      rows.map((r) => r.account),
    ),
    reportOf(usageAt, keysOf(usage ?? null)),
  ]);
  return cards.map((card) => {
    const accounts = own.get(card.id) ?? [];
    const ofKeys = reportOf(usageAt, keys.get(card.id) ?? []);
    const ofAccounts = reportOf(
      now,
      accounts.map((r) => r.account),
    );
    // A card that counts more than its accounts has key groups. Where a read it needs is missing or
    // stale, its requests are not known.
    const hasKeys = card.total > accounts.length;
    const isUnread =
      (hasKeys && (!usage || isStale(ofKeys, axis))) ||
      (accounts.length > 0 && isStale(ofAccounts, axis));
    return {
      id: card.id,
      name: label(card.id),
      total: card.total,
      ready: !usage && card.unknown ? null : card.ready,
      left: leftOf(accounts),
      next: nextOf(accounts, now),
      requests: isUnread ? null : requestsOf(totalTraffic([ofAccounts, ofKeys], axis)),
    };
  });
}
