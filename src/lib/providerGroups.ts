// The provider key groups of the stored config with their traffic: what the Provider keys tab lists,
// the overview counts and an excluded model reaches.
import type { Config } from "./api/config.ts";
import type { ApiKeyUsage } from "./api/observability.ts";
import { coolingModels, type Buckets, type CoolingModel } from "./credentials.ts";

/** The provider families the server's `api-keys` stores key groups under. */
export const families = [
  "claude",
  "codex",
  "gemini",
  "vertex",
  "openai-compatibility",
  "interactions",
  "xai",
  "meta",
] as const;
export type Family = (typeof families)[number];

export type Model = { name?: string; alias?: string; [field: string]: unknown };
export type Key = {
  "@id"?: string;
  auth_index?: string;
  "api-key"?: string;
  weight?: number;
  [field: string]: unknown;
};
/** Stored provider fields this page does not edit travel through writes unchanged. */
export type Group = {
  "@id"?: string;
  name?: string;
  "base-url"?: string;
  disabled?: boolean;
  keys?: Key[];
  models?: Model[];
  [field: string]: unknown;
};

/**
 * One family's effective value for the write precondition: `null` stays `null`, and an absent
 * family reads as the empty list.
 */
export function storedGroups(config: Config, family: Family): unknown {
  const section = config["api-keys"] as Record<string, unknown> | null | undefined;
  return section && family in section ? section[family] : [];
}

export const groupsOf = (stored: unknown): Group[] =>
  Array.isArray(stored) ? (stored as Group[]) : [];

/**
 * Display names, unique within the family: a group without a name reads "Group N", and a name an
 * earlier group already has gets its position appended (and more of them if that is taken too).
 * Labels only: the table and its actions address a group by its index.
 */
export function groupNames(groups: Group[], unnamed: (n: number) => string): string[] {
  const used = new Set<string>();
  return groups.map((g, i) => {
    const base = g.name?.trim() || unnamed(i + 1);
    let name = base;
    for (let n = i + 1; used.has(name); n += 1) name = `${base} #${n}`;
    used.add(name);
    return name;
  });
}

/** The families the usage report names differently: it uses the server's provider name. */
const usageNames: Partial<Record<Family, string>> = { interactions: "gemini-interactions" };

/** The family behind a name in the usage report; any other name is an OpenAI-compatible group's. */
export const familyOfUsage = (provider: string): Family =>
  families.find((family) => (usageNames[family] ?? family) === provider) ?? "openai-compatibility";

/** One key's requests per ten-minute bucket, with each bucket's span as the server writes it. */
type KeyTraffic = Buckets & { times: string[] };

/**
 * A key's line in the usage report, which is keyed by provider (by lower-cased group name for
 * OpenAI-compatible groups), then by auth_index.
 */
function keyReport(usage: ApiKeyUsage | undefined, family: Family, group: Group, key: Key) {
  const provider =
    family === "openai-compatibility"
      ? String(group.name ?? "").toLowerCase()
      : (usageNames[family] ?? family);
  const authIndex = key.auth_index ?? "";
  return { provider, authIndex, hit: authIndex ? usage?.[provider]?.[authIndex] : undefined };
}

/** Null when the server reported nothing for this key. */
export function keyTraffic(
  usage: ApiKeyUsage | undefined,
  family: Family,
  group: Group,
  key: Key,
): KeyTraffic | null {
  const { hit } = keyReport(usage, family, group, key);
  if (!hit || !Array.isArray(hit.recent_requests)) return null;
  return {
    total: hit.recent_requests.map((b) => (b.success || 0) + (b.failed || 0)),
    failed: hit.recent_requests.map((b) => b.failed || 0),
    times: hit.recent_requests.map((b) => b.time),
  };
}

/** What holds a key back: the whole of it, or some of its models. */
export type KeyWait = {
  /** The key as the usage report names it, which a reset is asked by. */
  provider: string;
  authIndex: string;
  /** When the key as a whole is back; undefined while it serves and only models of it cool. */
  until?: number;
  models: CoolingModel[];
};

/** Undefined for a key that nothing holds back at `now`. */
function keyWait(
  usage: ApiKeyUsage | undefined,
  family: Family,
  group: Group,
  key: Key,
  now: number,
): KeyWait | undefined {
  const { provider, authIndex, hit } = keyReport(usage, family, group, key);
  if (!hit) return undefined;
  const { cooldowns } = hit;
  // As an account's: a wait that is over by the page's clock is none, though the last report still
  // lists it. recover_at is the upstream's own reset.
  const whole = cooldowns
    .filter((c) => c.scope !== "model")
    .map((c) => Math.max(Date.parse(c.retry_at), Date.parse(c.recover_at || c.retry_at)))
    .filter((back) => back > now);
  const models = coolingModels({ cooldowns }, now);
  if (!whole.length && !models.length) return undefined;
  return {
    provider,
    authIndex,
    until: whole.length ? Math.min(...whole) : undefined,
    models,
  };
}

/** A group as the table shows it: where it is stored, its display name, its keys' traffic. */
export type Entry = {
  family: Family;
  index: number;
  group: Group;
  name: string;
  keys: { key: Key; traffic: KeyTraffic | null; wait?: KeyWait }[];
  /** Every key's traffic added up; null when no key has any reported. */
  traffic: KeyTraffic | null;
  /** Whether a usage report has been read: without one nothing says what the keys do. */
  isReported: boolean;
};

export function entryId(e: Pick<Entry, "family" | "group">): string {
  const id = e.group["@id"];
  if (!id) throw new Error("Provider group has no persisted identity");
  return `${e.family}:${id}`;
}

/** Every key's buckets added up, with the first reported key's bucket spans. */
function addUp(list: (KeyTraffic | null)[]): KeyTraffic | null {
  const known = list.filter((k): k is KeyTraffic => !!k);
  if (!known.length) return null;
  const n = Math.max(...known.map((k) => k.total.length));
  const add = (field: "total" | "failed") =>
    Array.from({ length: n }, (_, i) => known.reduce((s, k) => s + (k[field][i] ?? 0), 0));
  return { total: add("total"), failed: add("failed"), times: known[0].times };
}

/** Each family's groups as entries, in `families` order; a family with no group is left out. */
export function entriesOf(
  config: Config,
  usage: ApiKeyUsage | undefined,
  unnamed: (n: number) => string,
  now = Date.now(),
): [Family, Entry[]][] {
  return families.flatMap((family): [Family, Entry[]][] => {
    const groups = groupsOf(storedGroups(config, family));
    if (!groups.length) return [];
    const names = groupNames(groups, unnamed);
    const entries = groups.map((group, index) => {
      const keys = (group.keys ?? []).map((key) => ({
        key,
        traffic: keyTraffic(usage, family, group, key),
        wait: keyWait(usage, family, group, key, now),
      }));
      return {
        family,
        index,
        group,
        name: names[index],
        keys,
        traffic: addUp(keys.map((k) => k.traffic)),
        isReported: usage !== undefined,
      };
    });
    return [[family, entries]];
  });
}

/** A key failing in the window: at least half of its requests failed. */
export const isFailing = (traffic: Buckets | null) => {
  if (!traffic) return false;
  const failed = traffic.failed.reduce((a, b) => a + b, 0);
  const total = traffic.total.reduce((a, b) => a + b, 0);
  return failed > 0 && failed * 2 >= total;
};

/** Every key had at least one failed request in the window. */
const allReportErrors = (keys: Entry["keys"]) =>
  keys.every((k) => k.traffic?.failed.some((failed) => failed > 0));

/** A group's status, as the status filter (`show=`) names it. */
export const shows = [
  "ready",
  "unknown",
  "someFailing",
  "errors",
  "failing",
  "cooling",
  "noModels",
  "noKeys",
  "disabled",
] as const;
export type Show = (typeof shows)[number];

/** Whether the whole key waits, not only some of its models. */
const isHeld = ({ wait }: Entry["keys"][number]) => wait?.until !== undefined;

/** Whether the key itself is switched off: it excludes every model. */
const isOff = ({ key }: Entry["keys"][number]) => {
  const own = key["excluded-models"];
  return Array.isArray(own) && own.includes("*");
};

/** What holds back each key of the group that waits, as a whole or by some of its models. */
export const waitsOf = (entry: Pick<Entry, "keys">): KeyWait[] =>
  entry.keys.flatMap(({ wait }) => (wait ? [wait] : []));

/**
 * Switched off as a whole or key by key, holding no key or no model, unknown while no usage report
 * has been read. Of the keys that are on, where none serves now: cooling down if one waits, else
 * failing. Else some failing, every one with a failed request but none failing, or serving. Only an
 * OpenAI-compatible group needs a model list: the other families serve their provider's catalog
 * without one.
 */
export function showOf(entry: Pick<Entry, "family" | "group" | "keys" | "isReported">): Show {
  if (entry.group.disabled) return "disabled";
  if (!entry.keys.length) return "noKeys";
  if (entry.family === "openai-compatibility" && !entry.group.models?.some((m) => m.name))
    return "noModels";
  const on = entry.keys.filter((k) => !isOff(k));
  if (!on.length) return "disabled";
  if (!entry.isReported) return "unknown";
  const free = on.filter((k) => !isHeld(k));
  const failing = free.filter((k) => isFailing(k.traffic)).length;
  // None serves now; the first of those that wait is the next that will.
  if (failing === free.length) return free.length === on.length ? "failing" : "cooling";
  if (failing) return "someFailing";
  return allReportErrors(free) ? "errors" : "ready";
}

/**
 * How many provider keys there are, how many can serve, and how many are failing. A switched-off
 * group or key, a key that cools down and a group without a model are neither. `ready` is null when
 * it is unknown for a key that is set up to serve.
 */
export function countKeys(entries: Entry[]) {
  const counts = { total: 0, ready: 0 as number | null, failing: 0 };
  for (const entry of entries) {
    const show = showOf(entry);
    counts.total += entry.keys.length;
    if (show === "disabled" || show === "noModels") continue;
    for (const item of entry.keys) {
      if (isOff(item) || isHeld(item)) continue;
      if (show === "unknown") counts.ready = null;
      else if (isFailing(item.traffic)) counts.failing++;
      else if (counts.ready !== null) counts.ready++;
    }
  }
  return counts;
}
