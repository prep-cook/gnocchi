// Which models nothing can serve now, and why. An account serves its provider's whole catalog; a key
// group serves the models in its list, or the whole catalog when it has none. A model ID can be in
// several catalogs, so a row is called down only when no source that may serve has the ID.
import type { Row } from "../../lib/accountRows.ts";
import { countKeys, showOf, type Entry } from "../../lib/providerGroups.ts";
import { keyStepOf, stepOf } from "../../lib/triage.ts";
import { keyFamiliesOf } from "./exclusions.ts";
import { channels, isChannel, type Alias, type Channel, type Down } from "./modelConfig.ts";

const accountsHref = (provider: string) => `#accounts?provider=${encodeURIComponent(provider)}`;
export const keysHref = (family: string) => `${accountsHref(family)}&tab=keys`;

/** The provider's accounts; nobody signs in to AI Studio, which issues the Gemini API keys. */
export const providerHref = (channel: Channel) =>
  channel === "aistudio" ? keysHref("gemini") : accountsHref(channel);

/** Whether some of the keys can serve, or nothing says that they cannot. */
export const mayServe = (entries: Entry[]) => countKeys(entries).ready !== 0;

/** Whether the group serves only the models set for it. */
const isLimited = ({ group }: Entry) => !!group.models?.length;

const normal = (name: unknown) => String(name).trim().toLowerCase();

/** The names and aliases in the groups' own model lists. */
const namesIn = (entries: Entry[]) =>
  entries.flatMap((e) =>
    (e.group.models ?? []).flatMap(({ name, alias }) => [name, alias].filter(Boolean).map(normal)),
  );

/** The channel's key groups that hold a key. */
const keysOf = (channel: Channel, entries: Entry[]) =>
  entries.filter((e) => keyFamiliesOf[channel].includes(e.family) && e.keys.length > 0);

/** What a group that cannot serve asks for; one whose every key is switched off counts as off. */
export const stepOfKeys = (entry: Entry) =>
  ["off", "serving"].includes(keyStepOf(showOf(entry))) ? "off" : "act";

/**
 * Why no account or key of the provider can serve now, as Overview counts them, and the page that
 * says more; undefined while one can, or while that is unknown.
 */
export function downOf(channel: Channel, accounts: Row[], entries: Entry[]): Down | undefined {
  const rows = accounts.filter((row) => row.provider === channel);
  const groups = keysOf(channel, entries);
  if (rows.some((row) => row.view.ready) || mayServe(groups)) return undefined;
  const parts = [
    ...rows.map((row) => ({ step: stepOf(row.view), href: accountsHref(channel) })),
    ...groups.map((e) => ({ step: stepOfKeys(e), href: keysHref(e.family) })),
  ];
  for (const why of ["act", "wait", "off"] as const) {
    const part = parts.find(({ step }) => step === why);
    if (part) return { why, to: "why", href: part.href };
  }
  // Nobody signs in to AI Studio: it issues the Gemini API keys.
  return channel === "aistudio"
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
  accounts: Row[],
  entries: Entry[],
): Down | undefined {
  const groups = keysOf(channel, entries);
  const would = groups.filter((e) => !isLimited(e) || namesIn([e]).includes(normal(id)));
  const down = downOf(channel, accounts, would);
  const isListed = would.some(isLimited);
  const isUnlisted =
    down?.why === "none" ? groups.length > 0 : down?.why === "off" && !isListed && mayServe(groups);
  if (!isUnlisted) return down;
  const { family } = groups.find((e) => mayServe([e])) ?? groups[0];
  return { why: "unlisted", to: "why", href: keysHref(family) };
}

/**
 * Whether some source that may serve has the model ID, in any casing. Undefined while a provider
 * that serves its whole catalog, and so could serve any model, has not had it read. Aliases are the
 * accounts'.
 */
export function servedNames({ accounts, entries, idsOf, aliasesOf }: Sources) {
  const lists = wholeCatalogs(accounts, entries).map(idsOf);
  if (!lists.every(Boolean)) return undefined;
  const signedIn = channels.filter((c) => accounts.some((r) => r.provider === c && r.view.ready));
  const served = new Set([
    ...lists.flatMap((ids) => ids ?? []).map(normal),
    ...signedIn.flatMap((c) => aliasesOf(c).map((a) => normal(a.alias))),
    ...namesIn(entries.filter((e) => mayServe([e]))),
  ]);
  return (id: string) => served.has(normal(id));
}

/** Tells why nothing can serve a model of a channel; none is called down while that is unknown. */
export function downModels(sources: Sources) {
  const isServed = servedNames(sources);
  const { accounts, entries } = sources;
  return (channel: Channel, id: string): Down | undefined =>
    isServed && !isServed(id) ? whyDown(channel, id, accounts, entries) : undefined;
}
