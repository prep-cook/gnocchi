import type { Config } from "../../lib/api/config.ts";
import type { ModelDefinition } from "../../lib/api/routing.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import type { ModelPrice } from "../../lib/api/modelPrices.ts";
import { provider } from "../../lib/credentials.ts";
import { wildcard } from "../../lib/modelNames.ts";
import { modelSteps, type ModelStep } from "../../lib/triage.ts";

export const channels = [
  "claude",
  "codex",
  "antigravity",
  "kimi",
  "xai",
  "devin",
  "copilot",
  "meta",
  "vertex",
  "gemini",
  "aistudio",
] as const;
export type Channel = (typeof channels)[number];
export const isChannel = (value: unknown): value is Channel => channels.includes(value as Channel);
/**
 * API keys serve the `gemini` catalog, so it has no aliases or exclusions of signed-in accounts;
 * those are kept for `aistudio`, which only a connected AI Studio account serves.
 */
export const hasAccountRules = (channel: Channel) => channel !== "gemini";
export const aliasChannels = channels.filter(hasAccountRules);

/** The provider filter's value for an OpenAI-compatible group, apart from the families' own. */
export const groupFilter = (name: string) => `group:${name}`;
export const isGroupFilter = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("group:");

/** `fork` keeps the upstream name available beside the alias. */
export type Alias = { name: string; alias: string; fork?: boolean };
type Section = "model-alias" | "excluded-models";

export const configPath = (section: Section, channel: Channel) => `oauth/${section}/${channel}`;

const normal = (name: string) => name.trim().toLowerCase();

/** The aliases of the model `id`; the server drops one that is the name itself. */
export const aliasesFor = (aliases: Alias[], id: string) =>
  aliases.filter((a) => normal(a.name) === normal(id) && normal(a.alias) !== normal(id));

/** Whether these aliases of one model take the place of its name, which any `fork` keeps. */
export const isReplacedBy = (own: Alias[]) => own.length > 0 && !own.some((a) => a.fork);

/** One channel's list as the page shows it: a stored `null` and a key the file lacks are empty. */
export function readList<T>(config: Config, section: Section, channel: Channel): T[] {
  let node: unknown = config;
  for (const key of ["oauth", section, channel])
    node = node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined;
  return (node ?? []) as T[];
}

/**
 * A channel's aliases; one without accounts has none. The server accepts an entry that lacks its
 * name or its alias and ignores it, so it is left out.
 */
export const readAliases = (config: Config, channel: Channel): Alias[] =>
  hasAccountRules(channel)
    ? readList<Partial<Alias>>(config, "model-alias", channel).filter(
        (a): a is Alias => !!a.name?.trim() && !!a.alias?.trim(),
      )
    : [];

/**
 * Whether aliases apply to the account: the server applies them to signed-in accounts only, not to
 * API key groups or to API keys stored as account files.
 */
export const isSignedIn = (account: Credential) => account.account_type !== "api_key";

/** The families whose alias rules can work. Undefined while the accounts are not read. */
export const signedIn = (accounts: Credential[] | undefined): ReadonlySet<string> | undefined =>
  accounts && new Set(accounts.filter(isSignedIn).map(provider));

/** The family the alias form opens on: the one asked for, unless nothing asked and it cannot work. */
export function aliasStart(
  asked: { channel: Channel; model?: string },
  usable: ReadonlySet<string> | undefined,
): Channel {
  const own = hasAccountRules(asked.channel) ? asked.channel : aliasChannels[0];
  if (asked.model || !usable || usable.has(own)) return own;
  return aliasChannels.find((channel) => usable.has(channel)) ?? own;
}

/**
 * Whether the alias form may save: not while the accounts load, since the rule might not work, and
 * for every family when they cannot be read.
 */
export const takesAlias = (
  channel: Channel,
  usable: ReadonlySet<string> | undefined,
  isLoading: boolean,
) => !isLoading && (!usable || usable.has(channel));

/** What the alias form names: a model, and the provider once one is chosen or a model typed. */
export type AliasTarget = { channel?: Channel; model: string };

/** Another provider drops the model; a model keeps the provider it was typed under, `shown`. */
export function retarget(
  target: AliasTarget,
  shown: Channel,
  change: { channel: Channel } | { model: string },
): AliasTarget {
  if ("channel" in change)
    return { channel: change.channel, model: change.channel === shown ? target.model : "" };
  return change.model.trim()
    ? { channel: target.channel ?? shown, ...change }
    : { ...target, ...change };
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

/** The first stored pattern that hides `id`, as the server matches it. */
export function excludedBy(patterns: string[], id: string) {
  const lower = id.trim().toLowerCase();
  return patterns.find((p) => wildcard(p.trim().toLowerCase(), lower));
}

/**
 * Why nothing can serve a model: an account or key needs a person, the accounts come back by
 * themselves, all are switched off, the provider has none, or it has keys but the model is not in
 * the list the operator gave them. `href` leads to where that is put right: to
 * see why, to connect an account or to add a key. Neither is given where the dashboard has no
 * such page.
 */
export type Down = {
  why: "act" | "wait" | "off" | "none" | "unlisted";
  to?: "why" | "connect" | "addKey";
  href?: string;
};

/** A model's price from one source: the accounts, or the key group of the name `group`. */
export type SourcePrice = ModelPrice & { group?: string };

export interface ModelRow extends Record<string, unknown> {
  /** `<channel>/<id>`, or `<entryId of the group>/<id>`: one model ID can appear in two sources. */
  key: string;
  /** A family, `openai-compatibility`, or another provider that has an account. */
  channel: string;
  /** The OpenAI-compatible group that lists the model; its name stands for the provider. */
  groupName?: string;
  id: string;
  name: string;
  context: number;
  output: number;
  aliases: string[];
  /** The provider's own name for a model that clients ask for by an alias only. */
  upstream?: string;
  /** Every such name where a group lists several models under one alias, which serve it in turn. */
  upstreams?: readonly string[];
  /**
   * The ID without the prefix that a key group forces on it, or the name that an alias of the
   * accounts replaces: aliases and exclusions go by it.
   */
  bareId?: string;
  /** The first pattern that hides the model from the accounts or a provider key. */
  excludedBy?: string;
  /** Some accounts or keys still serve a model `excludedBy` hides elsewhere. */
  isPartial?: boolean;
  /** The OpenAI-compatible groups that serve it all the same. */
  servedBy?: string[];
  /** Given when nothing can serve it now. */
  down?: Down;
  /** Its price from each source; undefined while they are read. */
  prices?: readonly SourcePrice[];
}

/** The provider's own name for the model, which a price goes by; the first of several. */
export const upstreamName = (row: ModelRow) => row.upstream ?? (row.groupName ? row.name : row.id);

/** Hidden somewhere, but not everywhere: then the page never calls the model excluded. */
const isPartlyExcluded = (row: ModelRow) =>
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

/** The rows in the order of their groups; inside a group, as the catalogs list them. */
export const inStepOrder = (rows: ModelRow[]) =>
  [...rows].sort((a, b) => modelSteps.indexOf(modelStepOf(a)) - modelSteps.indexOf(modelStepOf(b)));

const stateOfStep: Record<ModelStep, "attention" | "off" | "info" | "ready"> = {
  down: "attention",
  available: "ready",
  partlyExcluded: "info",
  excluded: "off",
  unlisted: "off",
  unconnected: "off",
};

/** How a model's reason is marked: what waits or was switched off is not marked as a task. */
export function stateOf(row: ModelRow) {
  const step = modelStepOf(row);
  if (step === "down" && row.down?.why === "wait") return "waiting" as const;
  if (step === "down" && row.down?.why === "off") return "off" as const;
  return stateOfStep[step];
}

/** A served model that no catalog defines, by what clients ask for; `aliases` are its other IDs. */
export type NewModel = { id: string; upstream?: string; bareId?: string; aliases?: string[] };

/**
 * One provider's models with their aliases and exclusions. Gemini-format limits are read too. A
 * model that the accounts serve by aliases alone goes by the first of them, unless a key serves it
 * by its own name (`isKept`), since the aliases do not apply to keys.
 */
export function modelRows(
  channel: string,
  models: (NewModel & Partial<ModelDefinition>)[],
  aliases: Alias[],
  excluded: string[],
  isKept: (id: string) => boolean = () => false,
): ModelRow[] {
  return models.map((m) => {
    const own = aliasesFor(aliases, m.id);
    const names = [...own.map((a) => a.alias.trim()), ...(m.aliases ?? [])];
    const isReplaced = !m.upstream && isReplacedBy(own) && !isKept(m.id);
    const [id, ...others] = isReplaced ? names : [m.id, ...names];
    const { upstream, bareId } = isReplaced ? { upstream: m.id, bareId: m.id } : m;
    return {
      key: `${channel}/${m.upstream ?? m.id}`,
      channel,
      id,
      ...(upstream && { upstream }),
      ...(bareId && { bareId }),
      name: m.display_name ?? "",
      context: m.context_length ?? m.input_token_limit ?? 0,
      output: m.max_completion_tokens ?? m.output_token_limit ?? 0,
      aliases: others,
      excludedBy: excludedBy(excluded, m.bareId ?? m.id),
    };
  });
}

export interface RuleRow extends Record<string, unknown> {
  /** By content, so a row keeps it when one above it is removed. */
  key: string;
  channel: Channel;
  kind: "alias" | "excluded";
  /** An alias's position in `readAliases`, which the removal finds the stored entry by. */
  index: number;
  confirmed: unknown;
  /** The upstream model of an alias, or the excluded pattern. */
  pattern: string;
  alias?: string;
}

export function ruleRows(channel: Channel, aliases: Alias[], excluded: string[]): RuleRow[] {
  return [
    ...aliases.map((a, index) => ({
      key: `${channel}/alias/${a.alias}`,
      channel,
      kind: "alias" as const,
      index,
      confirmed: a,
      pattern: a.name,
      alias: a.alias,
    })),
    ...excluded.map((pattern, index) => ({
      key: `${channel}/excluded/${pattern}`,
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
