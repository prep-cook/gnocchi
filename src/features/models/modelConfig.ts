import type { SearchableItem } from "@astryxdesign/core/Typeahead";
import type { Config } from "../../lib/api/config.ts";
import type { ModelDefinition } from "../../lib/api/routing.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import { provider } from "../../lib/credentials.ts";
import { modelSteps, type ModelStep } from "../../lib/triage.ts";

export const channels = [
  "claude",
  "codex",
  "antigravity",
  "kimi",
  "xai",
  "meta",
  "vertex",
  "aistudio",
] as const;
export type Channel = (typeof channels)[number];
export const isChannel = (value: unknown): value is Channel => channels.includes(value as Channel);

/** `fork` keeps the upstream name available beside the alias. */
export type Alias = { name: string; alias: string; fork?: boolean };
export type Section = "model-alias" | "excluded-models";

export const configPath = (section: Section, channel: Channel) => `oauth/${section}/${channel}`;

/** One channel's list as the page shows it: a stored `null` and a key the file lacks are empty. */
export function readList<T>(config: Config, section: Section, channel: Channel): T[] {
  let node: unknown = config;
  for (const key of ["oauth", section, channel])
    node = node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined;
  return (node ?? []) as T[];
}

/**
 * The families whose alias rules can work: the server applies them to signed-in accounts only,
 * not to API key groups or to API keys stored as account files. Undefined while the accounts are
 * not read.
 */
export const signedIn = (accounts: Credential[] | undefined): ReadonlySet<string> | undefined =>
  accounts && new Set(accounts.filter((a) => a.account_type !== "api_key").map(provider));

/** The family the alias form opens on: the one asked for, unless nothing asked and it cannot work. */
export const aliasStart = (
  asked: { channel: Channel; model?: string },
  usable: ReadonlySet<string> | undefined,
): Channel =>
  asked.model || !usable || usable.has(asked.channel)
    ? asked.channel
    : (channels.find((channel) => usable.has(channel)) ?? asked.channel);

/**
 * Whether the alias form may save: not while the accounts load, since the rule might not work, and
 * for every family when they cannot be read.
 */
export const takesAlias = (
  channel: Channel,
  usable: ReadonlySet<string> | undefined,
  isLoading: boolean,
) => !isLoading && (!usable || usable.has(channel));

/**
 * The provider and model of the alias form. `channel` is unset until the user picks a provider or
 * a model; `typed` names a model the catalog does not list. `resets` counts the provider changes:
 * the model field is keyed by it, so it starts empty after each.
 */
export type AliasTarget = {
  channel?: Channel;
  picked: SearchableItem | null;
  typed: string;
  resets: number;
};

type TargetChange = { channel: Channel } | { picked: SearchableItem | null } | { typed: string };

/** A new provider drops the model; a model keeps the provider it was chosen under, `shown`. */
export function retarget(target: AliasTarget, shown: Channel, change: TargetChange): AliasTarget {
  if ("channel" in change)
    return { channel: change.channel, picked: null, typed: "", resets: target.resets + 1 };
  const next = { ...target, ...change };
  return next.picked || next.typed.trim() ? { ...next, channel: target.channel ?? shown } : next;
}

export type AliasProblems = { name?: "required"; alias?: "required" | "duplicate" | "same" };

/**
 * The server's `sanitize_aliases` drops an alias that
 * is empty, equal to its upstream name, or already taken, all compared ignoring case, so a form
 * that accepted one would report a success the runtime ignores.
 */
export function aliasProblems(name: string, alias: string, list: Alias[]): AliasProblems {
  const lower = alias.toLowerCase();
  let problem: AliasProblems["alias"];
  if (!alias) problem = "required";
  else if (name.toLowerCase() === lower) problem = "same";
  else if (list.some((a) => a.alias.trim().toLowerCase() === lower)) problem = "duplicate";
  return { name: name ? undefined : "required", alias: problem };
}

export const newAlias = (name: string, alias: string, keep: boolean): Alias =>
  keep ? { name, alias, fork: true } : { name, alias };

/**
 * The server's `wildcard`, which it applies to the
 * lowercased pattern and model ID: `*` matches any run, the rest must match in order.
 */
export function wildcard(pattern: string, value: string) {
  if (!pattern) return false;
  if (!pattern.includes("*")) return pattern === value;
  const parts = pattern.split("*");
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!value.startsWith(first)) return false;
  let rest = value.slice(first.length);
  if (!rest.endsWith(last)) return false;
  rest = rest.slice(0, rest.length - last.length);
  for (const segment of parts.slice(1, -1)) {
    if (!segment) continue;
    const at = rest.indexOf(segment);
    if (at < 0) return false;
    rest = rest.slice(at + segment.length);
  }
  return true;
}

/** The first stored pattern that hides `id`, as the server matches it. */
function excludedBy(patterns: string[], id: string) {
  const lower = id.trim().toLowerCase();
  return patterns.find((p) => wildcard(p.trim().toLowerCase(), lower));
}

/**
 * Why nothing can serve a model: an account or key needs a person, the accounts come back by
 * themselves, all are switched off, the provider has none, or it has keys but the model is not in
 * the list the operator gave them. `href` leads to where that is put right: to
 * see why, to connect an account or to add a key.
 */
export type Down = {
  why: "act" | "wait" | "off" | "none" | "unlisted";
  to: "why" | "connect" | "addKey";
  href: string;
};

export interface ModelRow extends Record<string, unknown> {
  /** `<channel>/<id>`: one model ID can appear in two families. */
  key: string;
  channel: Channel;
  id: string;
  name: string;
  context: number;
  output: number;
  aliases: string[];
  /** The first pattern that hides the model from the accounts or a provider key. */
  excludedBy?: string;
  /** Some accounts or keys still serve a model `excludedBy` hides elsewhere. */
  isPartial?: boolean;
  /** The OpenAI-compatible groups that serve it all the same. */
  servedBy?: string[];
  /** Given when nothing can serve it now. */
  down?: Down;
}

/** Hidden somewhere, but not everywhere: then the page never calls the model excluded. */
export const isPartlyExcluded = (row: ModelRow) =>
  !!row.excludedBy && (!!row.isPartial || !!row.servedBy?.length);

const stepOfWhy: Record<Down["why"], ModelStep> = {
  act: "down",
  wait: "down",
  off: "down",
  none: "unconnected",
  unlisted: "unlisted",
};

/** A model the operator excluded everywhere needs nobody, so that comes before `down`. */
export function modelStepOf(row: ModelRow): ModelStep {
  if (row.excludedBy && !isPartlyExcluded(row)) return "excluded";
  if (row.down) return stepOfWhy[row.down.why];
  return row.excludedBy ? "partlyExcluded" : "available";
}

/** One family's catalog with its aliases and exclusions. Gemini-format limits are read too. */
export function modelRows(
  channel: Channel,
  models: ModelDefinition[],
  aliases: Alias[],
  excluded: string[],
): ModelRow[] {
  return models.map((m) => ({
    key: `${channel}/${m.id}`,
    channel,
    id: m.id,
    name: m.display_name ?? "",
    context: m.context_length ?? m.input_token_limit ?? 0,
    output: m.max_completion_tokens ?? m.output_token_limit ?? 0,
    aliases: aliases
      .filter((a) => a.name.trim().toLowerCase() === m.id.toLowerCase())
      .map((a) => a.alias),
    excludedBy: excludedBy(excluded, m.id),
  }));
}

export interface RuleRow extends Record<string, unknown> {
  key: string;
  channel: Channel;
  kind: "alias" | "excluded";
  /** An alias's position in the stored list, which the removal writes by. */
  index: number;
  confirmed: unknown;
  /** The upstream model of an alias, or the excluded pattern. */
  pattern: string;
  alias?: string;
  fork?: boolean;
}

export function ruleRows(channel: Channel, aliases: Alias[], excluded: string[]): RuleRow[] {
  return [
    ...aliases.map((a, index) => ({
      key: `${channel}/alias/${index}`,
      channel,
      kind: "alias" as const,
      index,
      confirmed: a,
      pattern: a.name,
      alias: a.alias,
      fork: a.fork,
    })),
    ...excluded.map((pattern, index) => ({
      key: `${channel}/excluded/${index}`,
      channel,
      kind: "excluded" as const,
      index,
      confirmed: pattern,
      pattern,
    })),
  ];
}

/** Search across a row's identifiers, ignoring case and outer spaces. */
export function matchesQuery(texts: (string | undefined)[], query: string) {
  const q = query.trim().toLowerCase();
  return !q || texts.some((text) => text?.toLowerCase().includes(q));
}

/**
 * Token counts as `200K`, `1.5K`, `1M` in every language, as model cards write them (a Chinese
 * compact form would read 20万); null when the definition gives no limit.
 */
export function kilo(n: number) {
  return n > 0
    ? new Intl.NumberFormat("en", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(n)
    : null;
}

/** DESIGN.md "Pages": a long list pages at 20 rows. */
export const PAGE_SIZE = 20;

/** The rows of a 1-based page, the page clamped to the ones that exist. */
export function pageOf<T>(rows: T[], page: number) {
  const last = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const at = Math.min(Math.max(1, Math.trunc(page) || 1), last);
  return { page: at, rows: rows.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE) };
}

/** A row of the model table: a group's header, or a model. */
export type Item =
  | { kind: "step"; key: string; step: ModelStep; count: number; isFolded: boolean }
  | { kind: "model"; key: string; row: ModelRow };

/**
 * One page of the models under their groups' headers; `total` counts the rows of the open groups.
 * A header is on every page that has rows of its group, a folded one where its rows would start.
 */
export function pageItems(rows: ModelRow[], page: number, folded: ReadonlySet<ModelStep>) {
  const groups = modelSteps
    .map((step) => ({ step, rows: rows.filter((row) => modelStepOf(row) === step) }))
    .filter((group) => group.rows.length);
  const open = groups.flatMap(({ step, rows: own }) => (folded.has(step) ? [] : own));
  const shown = pageOf(open, page);
  const from = (shown.page - 1) * PAGE_SIZE;
  const to = from + shown.rows.length;
  let next = 0;
  const items = groups.flatMap(({ step, rows: own }): Item[] => {
    const isFolded = folded.has(step);
    const start = next;
    if (!isFolded) next += own.length;
    const here = isFolded ? [] : own.slice(Math.max(0, from - start), Math.max(0, to - start));
    const startsHere = start >= from && (start < to || to === open.length);
    if (isFolded ? !startsHere : !here.length) return [];
    return [
      { kind: "step", key: `step:${step}`, step, count: own.length, isFolded },
      ...here.map((row): Item => ({ kind: "model", key: row.key, row })),
    ];
  });
  return { page: shown.page, items, total: open.length };
}
