// Where a model can be excluded: the signed-in accounts of its family, and every provider key group
// that serves the same family. One rule on the page is one pattern written to all of them.
import type { Config } from "../../lib/api/config.ts";
import { absent, storedValue } from "../../lib/configPath.ts";
import {
  groupsOf,
  storedGroups,
  type Entry,
  type Family,
  type Group,
  type Key,
} from "../../lib/providerGroups.ts";
import { wildcard } from "../../lib/modelNames.ts";
import { configPath, excludedBy, hasAccountRules, readList, type Channel } from "./modelConfig.ts";

/** The key families that serve each channel's models. */
export const keyFamiliesOf: Record<Channel, readonly Family[]> = {
  claude: ["claude"],
  codex: ["codex"],
  antigravity: [],
  kimi: [],
  xai: ["xai"],
  devin: [],
  copilot: [],
  meta: ["meta"],
  vertex: ["vertex"],
  gemini: ["gemini", "interactions"],
  aistudio: [],
};

/** The family without exclusions. */
const COMPATIBLE: Family = "openai-compatibility";

/** The pattern the server keeps on a key that is switched off. It says nothing about a model. */
const KEY_OFF = "*";

/**
 * What excluding every model writes to a key with a list of its own. The server matches it like
 * `*`, and allowing them again can tell the key from one that was switched off before.
 */
const EVERY_MODEL = "**";
const onKey = (pattern: string) => (pattern === KEY_OFF ? EVERY_MODEL : pattern);

type Source = { patterns: readonly string[] };

const listOf = (holder: Record<string, unknown>) => holder["excluded-models"];
const patternsOf = (value: unknown) => (Array.isArray(value) ? (value as string[]) : []);

/** A key's own list; null when it takes its group's, or is switched off and so excludes nothing. */
function ownList(key: Key): string[] | null {
  const own = listOf(key);
  return Array.isArray(own) && !own.includes(KEY_OFF) ? (own as string[]) : null;
}

/** Whether the key does not serve the model: its own list replaces its group's, even when empty. */
export function isHiddenOn(group: Group, key: Key, id: string) {
  const own = listOf(key);
  const patterns = Array.isArray(own) ? (own as string[]) : patternsOf(listOf(group));
  return excludedBy(patterns, id) !== undefined;
}

const groupsIn = (config: Config, channel: Channel) =>
  keyFamiliesOf[channel].map((family) => [family, groupsOf(storedGroups(config, family))] as const);

/** One list per place that decides what is served: the accounts, and each key of each group. */
function sourcesOf(config: Config, channel: Channel): Source[] {
  const keys = groupsIn(config, channel).flatMap(([, groups]) =>
    groups.flatMap((group) =>
      (group.keys ?? []).flatMap((key) => {
        const own = listOf(key);
        // A key's own list replaces its group's, even when it is empty.
        if (!Array.isArray(own)) return [{ patterns: patternsOf(listOf(group)) }];
        const patterns = ownList(key)?.map((p) => (p === EVERY_MODEL ? KEY_OFF : p));
        return patterns ? [{ patterns }] : [];
      }),
    ),
  );
  if (!hasAccountRules(channel)) return keys;
  return [{ patterns: readList<string>(config, "excluded-models", channel) }, ...keys];
}

/** Whether there is a list to write an exclusion to: the accounts', or a key group's. */
export const canExclude = (config: Config, channel: Channel) =>
  hasAccountRules(channel) || groupsIn(config, channel).some(([, groups]) => groups.length > 0);

/** The patterns that hide something: a group's list counts only where a key of it takes it. */
export const hidingPatterns = (config: Config, channel: Channel): string[] => [
  ...new Set(sourcesOf(config, channel).flatMap((source) => source.patterns)),
];

/** Every pattern stored for the channel, also one that hides nothing, so that it can be removed. */
export function excludedPatterns(config: Config, channel: Channel): string[] {
  const groups = groupsIn(config, channel).flatMap(([, list]) => list);
  return [
    ...new Set([
      ...hidingPatterns(config, channel),
      ...groups.flatMap((group) => patternsOf(listOf(group))),
    ]),
  ];
}

/** True when the accounts and every key already exclude `pattern`, so nothing is left to write. */
export function isExcluded(config: Config, channel: Channel, pattern: string) {
  const sources = sourcesOf(config, channel);
  // Keys that are all switched off exclude nothing; their group's list may still be written.
  return sources.length > 0 && sources.every(({ patterns }) => patterns.includes(pattern));
}

/**
 * Whether the model is hidden from the accounts and every key, from some of them, or none. A source
 * that hides every model is switched off, which says nothing about one model while others serve it.
 */
export function coverage(config: Config, channel: Channel, id: string): "all" | "some" | "none" {
  const lower = id.trim().toLowerCase();
  const sources = sourcesOf(config, channel);
  const hidden = sources.filter(({ patterns }) =>
    patterns.some((p) => wildcard(p.trim().toLowerCase(), lower)),
  );
  if (hidden.length && hidden.length === sources.length) return "all";
  return hidden.some(({ patterns }) => !patterns.includes(KEY_OFF)) ? "some" : "none";
}

/**
 * How a model's row says that it is hidden. The pattern is one about this model where there is one:
 * the row takes it off again, and `*` would switch a whole source back on.
 */
export function hidingOf(config: Config, channel: Channel, id: string) {
  const hidden = coverage(config, channel, id);
  if (hidden === "none") return { excludedBy: undefined, isPartial: false };
  const patterns = hidingPatterns(config, channel);
  const own = patterns.filter((pattern) => pattern !== KEY_OFF);
  return { excludedBy: excludedBy(own, id) ?? KEY_OFF, isPartial: hidden === "some" };
}

/** Both give back `list` itself where nothing changes. */
type Edit = (list: readonly string[], patterns: readonly string[]) => readonly string[];
const added: Edit = (list, patterns) => {
  const fresh = patterns.filter((p) => !list.includes(p));
  return fresh.length ? [...list, ...fresh] : list;
};
const removed: Edit = (list, patterns) =>
  list.some((p) => patterns.includes(p)) ? list.filter((p) => !patterns.includes(p)) : list;

/** The group with `patterns` added to or taken off its list and each of its keys' own lists. */
function editGroup(group: Group, patterns: readonly string[], edit: Edit): Group {
  const before = patternsOf(listOf(group));
  const after = edit(before, patterns);
  const next: Group = after === before ? group : { ...group, "excluded-models": after };
  if (next !== group && !after.length) delete next["excluded-models"];
  let isChanged = next !== group;
  const keys = group.keys?.map((key) => {
    const own = ownList(key);
    if (!own) return key;
    const list = edit(own, patterns.map(onKey));
    if (list === own) return key;
    isChanged = true;
    // An emptied list stays: without one the key would take the group's.
    return { ...key, "excluded-models": list };
  });
  return isChanged ? { ...next, keys } : group;
}

type Part = { path: string; before: unknown; next: unknown };

/** The condition that `path` stays as it is. Without a value there, that its parent stays empty. */
function unchanged(config: Config, path: string): Part {
  const steps = path.split("/").map((_, i, keys) => keys.slice(0, i + 1).join("/"));
  const isEmpty = (step: string) => [absent, null].includes(storedValue(config, step) as null);
  const at = steps.find(isEmpty) ?? path;
  const before = storedValue(config, at);
  return { path: at, before, next: before };
}

/** What a write of the channel's exclusions is named by where it does not say itself. */
export const exclusionPath = (channel: Channel) =>
  hasAccountRules(channel)
    ? configPath("excluded-models", channel)
    : `api-keys/${keyFamiliesOf[channel][0]}`;

/** The accounts' part of the write. */
function accountsPart(
  config: Config,
  channel: Channel,
  patterns: readonly string[],
  edit: Edit,
): Part {
  const path = configPath("excluded-models", channel);
  const list = readList<string>(config, "excluded-models", channel);
  const next = edit(list, patterns);
  return next === list
    ? unchanged(config, path)
    : { path, before: storedValue(config, path), next };
}

/**
 * The writes that exclude `patterns` for the channel, or allow them again, in every place at once.
 * A place that needs no change is written as it is, so the server refuses when it changed
 * meanwhile. Empty when no place would change.
 */
export function exclusionChanges(
  config: Config,
  channel: Channel,
  patterns: readonly string[],
  to: "excluded" | "allowed",
): Part[] {
  const edit = to === "excluded" ? added : removed;
  const accounts = hasAccountRules(channel) ? [accountsPart(config, channel, patterns, edit)] : [];
  const keys = groupsIn(config, channel).map(([family, groups]) => {
    const edited = groups.map((group) => editGroup(group, patterns, edit));
    const at = `api-keys/${family}`;
    if (edited.every((group, i) => group === groups[i])) return unchanged(config, at);
    return { path: at, before: storedValue(config, at), next: edited };
  });
  const parts = [...accounts, ...keys];
  if (parts.every((part) => part.next === part.before)) return [];
  // What is said to be excluded also depends on the groups that cannot exclude it.
  return to === "excluded" ? [...parts, unchanged(config, `api-keys/${COMPATIBLE}`)] : parts;
}

/**
 * The key groups and keys that lose `pattern` when it is allowed again. Whether one had it before
 * it was excluded everywhere is stored nowhere, so the page says this first.
 */
export function holders(entries: Entry[], channel: Channel, pattern: string) {
  return entries
    .filter(({ family }) => keyFamiliesOf[channel].includes(family))
    .flatMap(({ name, group }): { name: string; key?: number }[] => [
      ...(patternsOf(listOf(group)).includes(pattern) ? [{ name }] : []),
      ...(group.keys ?? []).flatMap((key, i) =>
        ownList(key)?.includes(onKey(pattern)) ? [{ name, key: i + 1 }] : [],
      ),
    ]);
}

/**
 * The switched-off keys that an exclusion of `pattern` leaves as they are: a list of its own with
 * `*` is not written to, so such a key lacks the pattern when it is switched on again.
 */
export function skippedKeys(entries: Entry[], channel: Channel, pattern: string) {
  return entries
    .filter(({ family }) => keyFamiliesOf[channel].includes(family))
    .flatMap(({ name, group }) =>
      (group.keys ?? []).flatMap((key, i) => {
        const own = patternsOf(listOf(key));
        const isSkipped = own.includes(KEY_OFF) && !own.includes(onKey(pattern));
        return isSkipped ? [{ name, key: i + 1 }] : [];
      }),
    );
}

/** Which place a refused write names: the accounts, a key family, or neither. */
export function refusedPart(path: string): "accounts" | Family | null {
  if (/^oauth(\/|$)/.test(path)) return "accounts";
  const [root, family] = path.split("/");
  const known = [...Object.values(keyFamiliesOf).flat(), COMPATIBLE];
  return root === "api-keys" ? (known.find((f) => f === family) ?? null) : null;
}

/**
 * The OpenAI-compatible groups that still serve a model `pattern` matches. They have no exclusion
 * list on the server: a model leaves them only by leaving their model list.
 */
export function stillServing(entries: Entry[], pattern: string): string[] {
  const lower = pattern.trim().toLowerCase();
  return entries
    .filter(
      ({ family, group }) =>
        family === COMPATIBLE &&
        !group.disabled &&
        group.models?.some((m) => wildcard(lower, String(m.alias || m.name || "").toLowerCase())),
    )
    .map((entry) => entry.name);
}
