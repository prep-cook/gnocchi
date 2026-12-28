// What each model of the page costs, from the server's prices, and how a row says it.
import type { ModelPrice } from "../../lib/api/modelPrices.ts";
import { t } from "../../lib/i18n.ts";
import { dollars } from "../../lib/ownPrices.ts";
import { entryId, type Entry } from "../../lib/providerGroups.ts";
import { keyFamiliesOf } from "./exclusions.ts";
import {
  channels,
  isChannel,
  upstreamName,
  type ModelRow,
  type NewModel,
  type SourcePrice,
} from "./modelConfig.ts";
import { askedAs, registeredIds } from "./serving.ts";

/** The key groups that a row's model can be served by: its own, or all of its provider's. */
const groupsOf = (row: ModelRow, entries: readonly Entry[]) =>
  entries.filter((entry) => {
    if (row.groupName) return row.key.startsWith(`${entryId(entry)}/`);
    return isChannel(row.channel) && keyFamiliesOf[row.channel].includes(entry.family);
  });

/** Each row's prices, one for every source that serves it: the accounts first, then the groups. */
export function pricesBy(models: readonly ModelPrice[], entries: readonly Entry[]) {
  const byModel = new Map<string, ModelPrice[]>();
  for (const price of models) {
    const name = price.model.toLowerCase();
    byModel.set(name, [...(byModel.get(name) ?? []), price]);
  }
  return (row: ModelRow): SourcePrice[] => {
    const names = row.upstreams ?? [upstreamName(row)];
    const prices = names.flatMap((name) => byModel.get(name.toLowerCase()) ?? []);
    const accounts = row.groupName
      ? []
      : prices.filter((price) => price.key_group === null && price.provider === row.channel);
    const groups = groupsOf(row, entries).flatMap(({ group, name }) =>
      prices
        .filter((price) => price.key_group === group["@id"])
        .map((price) => ({ ...price, group: name })),
    );
    return [...accounts, ...groups];
  };
}

/** `prices` with those of the row's own sources first: another provider's list can differ. */
export const ownSourcesFirst = (prices: readonly ModelPrice[], row: ModelRow | undefined) => [
  ...(row?.prices ?? []),
  ...prices,
];

/** What clients ask the key group for its `model` by: its alias there, and the group's prefix. */
function askedOf({ group }: Entry, model: string, isPrefixForced: boolean): NewModel {
  const listed = group.models?.find(
    ({ name }) => String(name).trim().toLowerCase() === model.toLowerCase(),
  );
  const asked = listed ? askedAs(listed) : model;
  const [id, ...aliases] = registeredIds(group, asked, isPrefixForced);
  return {
    id,
    ...(id !== model && { upstream: model }),
    ...(id !== asked && { bareId: asked }),
    ...(aliases.length > 0 && { aliases }),
  };
}

/**
 * The served models that no catalog defines, such as one that has just come out, by the provider
 * whose accounts or key group serve them. An OpenAI-compatible group is not among these: it has a
 * row for each model it lists. A key group's prefix is in the IDs as in `compatRows`. `catalogOf` is
 * undefined for a catalog that could not be read.
 */
export function newModels(
  models: readonly ModelPrice[],
  entries: readonly Entry[],
  catalogOf: (provider: string) => readonly { id: string }[] | undefined,
  isPrefixForced = false,
) {
  const found = new Map<string, NewModel[]>();
  const seen = new Set<string>();
  for (const { provider, key_group, model } of models) {
    const entry = entries.find(({ group }) => group["@id"] === key_group);
    const from =
      key_group === null
        ? provider
        : channels.find((channel) => entry && keyFamiliesOf[channel].includes(entry.family));
    const catalog = from && catalogOf(from);
    if (!catalog) continue;
    const isSame = (name: unknown) => String(name).trim().toLowerCase() === model.toLowerCase();
    const key = `${from}/${model.toLowerCase()}`;
    if (seen.has(key) || catalog.some(({ id }) => isSame(id))) continue;
    seen.add(key);
    const named = entry ? askedOf(entry, model, isPrefixForced) : { id: model };
    found.set(from, [...(found.get(from) ?? []), named]);
  }
  return found;
}

/** The operator set it, for the model or for the key group. */
const isOwn = ({ origin }: ModelPrice) => origin === "key_group" || origin === "model";

/** "×0.3" where the list's price is multiplied; a price of the operator's own says that it is. */
export function markOf(price: ModelPrice) {
  if (isOwn(price)) return t("models.price.own");
  return price.price && Number(price.multiplier ?? 1) !== 1
    ? t("models.price.times", { n: String(Number(price.multiplier)) })
    : undefined;
}

/** The lowest to the highest of `amounts`: "$3", "$0.90–3", or a dash for none. */
function rangeWords(amounts: (string | null | undefined)[]) {
  const known = amounts.filter((amount) => amount !== null && amount !== undefined).map(Number);
  if (!known.length) return "—";
  const [low, high] = [Math.min(...known), Math.max(...known)];
  return low === high ? dollars(low) : `${dollars(low)}–${dollars(high).replace("$", "")}`;
}

/**
 * A model's price in one line: input and output, from the lowest to the highest where its sources
 * differ, and what is to be said of it. Undefined where nothing serves the model.
 */
export function priceWords(
  prices: readonly SourcePrice[],
): { amount: string; mark?: string } | undefined {
  if (!prices.length) return undefined;
  const priced = prices.flatMap(({ price }) => price ?? []);
  if (!priced.length) return { amount: t("usage.cost.noPrice") };
  const input = rangeWords(priced.map((price) => price.input));
  const output = rangeWords(priced.map((price) => price.output));
  return { amount: `${input} / ${output}`, mark: sharedMark(prices) };
}

function sharedMark(prices: readonly SourcePrice[]) {
  if (prices.every(isOwn)) return t("models.price.own");
  if (prices.some(isOwn)) return t("models.price.partlyOwn");
  if (prices.some(({ price }) => !price)) return t("usage.cost.partly");
  const marks = new Set(prices.map(markOf));
  return marks.size === 1 ? [...marks][0] : undefined;
}
