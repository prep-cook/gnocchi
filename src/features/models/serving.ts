// Which models nothing can serve now, and why. An account serves its provider's whole catalog; a key
// group serves the models in its list, or the whole catalog when it has none. A model ID can be in
// several catalogs, so a row is called down only when no source that may serve has the ID.
import { accountsHref, type Row } from "../../lib/accountRows.ts";
import type { Config } from "../../lib/api/config.ts";
import { countKeys, showOf, type Entry, type Group, type Model } from "../../lib/providerGroups.ts";
import { keyStepOf, stepOf } from "../../lib/triage.ts";
import { keyFamiliesOf } from "./exclusions.ts";
import { channels, isChannel, type Alias, type Channel, type Down } from "./modelConfig.ts";

/** Whether some of the keys can serve, or nothing says that they cannot. */
export const mayServe = (entries: Entry[]) => countKeys(entries).ready !== 0;

/** Whether the group serves only the models set for it. */
const isLimited = ({ group }: Entry) => !!group.models?.length;

const normal = (name: unknown) => String(name).trim().toLowerCase();

/** What clients ask a listed model by: the server registers an alias in place of the name. */
export const askedAs = ({ name, alias }: Model) =>
  String(alias ?? "").trim() || String(name ?? "").trim();

/** Whether a group with a prefix serves its models under that alone. */
export const forcesPrefix = (config: Config | undefined) =>
  !!(config?.routing as { "force-model-prefix"?: boolean } | undefined)?.["force-model-prefix"];

/**
 * The IDs the server registers for one of a group's models: the ID itself and, under the group's
 * prefix, `prefix/id`, which alone is left with `routing.force-model-prefix`.
 */
export function registeredIds(group: Group, id: string, isPrefixForced: boolean): string[] {
  const prefix = (typeof group.prefix === "string" ? group.prefix : "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!prefix || prefix.includes("/")) return [id];
  const prefixed = `${prefix}/${id}`;
  return isPrefixForced && prefix !== id ? [prefixed] : [id, prefixed];
}

/** What the groups' own model lists serve. */
const namesIn = (entries: Entry[], isPrefixForced: boolean) =>
  entries.flatMap((e) =>
    (e.group.models ?? []).flatMap((model) => {
      const id = askedAs(model);
      return id ? registeredIds(e.group, id, isPrefixForced) : [];
    }),
  );

/** The channel's key groups that hold a key. */
const keysOf = (channel: Channel, entries: Entry[]) =>
  entries.filter((e) => keyFamiliesOf[channel].includes(e.family) && e.keys.length > 0);

/** What a group that cannot serve asks for; one whose every key is switched off counts as off. */
export function stepOfKeys(entry: Entry) {
  const step = keyStepOf(showOf(entry));
  if (step === "wait") return step;
  return step === "off" || step === "serving" ? "off" : "act";
}

/**
 * Why no account or key of the provider can serve now, as Overview counts them, and the page that
 * says more; undefined while one can, or while that is unknown.
 */
export function downOf(channel: Channel, accounts: Row[], entries: Entry[]): Down | undefined {
  const rows = accounts.filter((row) => row.provider === channel);
  const groups = keysOf(channel, entries);
  if (rows.some((row) => row.view.ready) || mayServe(groups)) return undefined;
  const parts = [
    ...rows.map((row) => ({ step: stepOf(row.view), href: accountsHref({ provider: channel }) })),
    ...groups.map((e) => ({
      step: stepOfKeys(e),
      href: accountsHref({ provider: e.family }),
    })),
  ];
  for (const why of ["act", "wait", "off"] as const) {
    const part = parts.find(({ step }) => step === why);
    if (part) return { why, to: "why", href: part.href };
  }
  // Keys alone serve `gemini`; an AI Studio account connects to the server by itself.
  if (channel === "aistudio") return { why: "none" };
  return channel === "gemini"
    ? { why: "none", to: "addKey", href: "#accounts?open=connect&connect=gemini" }
    : { why: "none", to: "connect", href: "#accounts?open=connect" };
}

/** The accounts' providers that have no catalog of their own on this page. */
export const otherProviders = (accounts: Row[]) =>
  [...new Set(accounts.map((row) => row.provider))]
    .filter((provider) => !isChannel(provider))
    .sort();

type Sources = {
  accounts: Row[];
  entries: Entry[];
  /** The model IDs of each channel and of each of `otherProviders`; undefined when unread. */
  idsOf: (provider: string) => string[] | undefined;
  aliasesOf: (channel: Channel) => Alias[];
  /** `routing.force-model-prefix` is on. */
  isPrefixForced?: boolean;
};

/**
 * The providers whose whole catalog is served: one with a ready account, or with a key group that
 * may serve and has no model list of its own. Only these catalogs are needed to tell what is served.
 */
export function wholeCatalogs(accounts: Row[], entries: Entry[]): string[] {
  const ready = accounts.filter((row) => row.view.ready);
  const families = entries.filter((e) => !isLimited(e) && mayServe([e])).map((e) => e.family);
  const own = channels.filter(
    (channel) =>
      ready.some((row) => row.provider === channel) ||
      keyFamiliesOf[channel].some((family) => families.includes(family)),
  );
  return [...own, ...otherProviders(ready)];
}

/**
 * Why nothing serves the model, from the accounts and keys that would. Without any, or with those
 * switched off while another key works, it is the keys' own list that leaves it out.
 */
function whyDown(
  channel: Channel,
  id: string,
  { accounts, entries, isPrefixForced = false }: Sources,
): Down | undefined {
  const groups = keysOf(channel, entries);
  const would = groups.filter(
    (e) => !isLimited(e) || namesIn([e], isPrefixForced).map(normal).includes(normal(id)),
  );
  const down = downOf(channel, accounts, would);
  const isListed = would.some(isLimited);
  const isUnlisted =
    down?.why === "none" ? groups.length > 0 : down?.why === "off" && !isListed && mayServe(groups);
  if (!isUnlisted) return down;
  const { family } = groups.find((e) => mayServe([e])) ?? groups[0];
  return { why: "unlisted", to: "why", href: accountsHref({ provider: family }) };
}

/**
 * The model IDs of the sources that may serve, as written, one as often as it is had. Undefined
 * while a provider that serves its whole catalog, and so could serve any model, has not had it
 * read. Aliases are the accounts'.
 */
export function servedList(sources: Sources): string[] | undefined {
  const { accounts, entries, idsOf, aliasesOf, isPrefixForced = false } = sources;
  const lists = wholeCatalogs(accounts, entries).map(idsOf);
  if (!lists.every(Boolean)) return undefined;
  const signedIn = channels.filter((c) => accounts.some((r) => r.provider === c && r.view.ready));
  return [
    ...lists.flatMap((ids) => ids ?? []),
    ...signedIn.flatMap((c) => aliasesOf(c).map((a) => a.alias)),
    ...namesIn(
      entries.filter((e) => mayServe([e])),
      isPrefixForced,
    ),
  ];
}

/** Whether `servedList` has the model ID, in any casing; undefined where that is. */
export function servedNames(sources: Sources) {
  const list = servedList(sources);
  if (!list) return undefined;
  const served = new Set(list.map(normal));
  return (id: string) => served.has(normal(id));
}

/** What the accounts and keys of `channel` serve; undefined while its catalog is needed and unread. */
function servedBy(channel: Channel, { accounts, entries, ...sources }: Sources) {
  return servedNames({
    ...sources,
    accounts: accounts.filter((row) => row.provider === channel),
    entries: keysOf(channel, entries),
  });
}

/**
 * Tells why no account or key of a channel serves a model, also when another provider serves the
 * same ID; none is called down while that is unknown.
 */
export function downModels(sources: Sources) {
  const served = new Map(channels.map((channel) => [channel, servedBy(channel, sources)]));
  return (channel: Channel, id: string): Down | undefined =>
    served.get(channel)?.(id) === false ? whyDown(channel, id, sources) : undefined;
}
