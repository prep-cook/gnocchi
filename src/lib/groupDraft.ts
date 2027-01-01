// A key group as its add and edit form holds it, and the stored group the form writes back.
import { equal } from "./compare.ts";
import {
  groupPricesErrors,
  groupPricesOf,
  rebaseGroupPrices,
  storedGroupPrices,
  type GroupPrices,
  type GroupPricesErrors,
} from "./groupPrices.ts";
import type { Family, Group, Key, Model } from "./providerGroups.ts";
import {
  isMaskedProxy,
  isSameProxy,
  joinProxy,
  proxyProblem,
  splitProxy,
  type ProxyFields,
} from "./proxyAddress.ts";

/**
 * `id` names a stored key: an empty `secret` keeps it, unless `resend` asks for the one that was
 * typed for another URL. A new key has no `id`; `row` tells it from the other new ones, whatever
 * is removed before it.
 */
export type KeyDraft = {
  id?: string;
  row?: number;
  secret: string;
  weight: string;
  resend?: true;
};
export type GroupDraft = {
  name: string;
  baseUrl: string;
  prefix: string;
  /** One model per line, `name` or `name = alias`. */
  models: string;
  keys: KeyDraft[];
  /** Absent in the form of a new group, which does not ask for them. */
  proxy?: ProxyFields;
  prices?: GroupPrices;
  /** The stored headers typed again for a new URL or proxy, by `HiddenField` path. */
  hidden?: Record<string, string>;
};

let rows = 0;
export const newKeyDraft = (): KeyDraft => ({ row: ++rows, secret: "", weight: "" });

/** `name = alias` for a renamed model, the bare name otherwise. */
export const modelText = (m: Model) =>
  m.alias && m.alias !== m.name ? `${m.name} = ${m.alias}` : String(m.name ?? "");

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The group's own proxy as the server shows it. */
export const proxyOf = (group: Group | undefined) => splitProxy(text(group?.["proxy-url"]));

export const draftOf = (group: Group): GroupDraft => ({
  name: group.name ?? "",
  baseUrl: group["base-url"] ?? "",
  prefix: text(group.prefix),
  proxy: proxyOf(group),
  models: (group.models ?? [])
    .filter((m) => m.name)
    .map(modelText)
    .join("\n"),
  keys: (group.keys ?? []).map((key) => ({
    id: key["@id"],
    secret: "",
    weight: key.weight === undefined || key.weight === null ? "" : String(key.weight),
  })),
  prices: groupPricesOf(group.prices),
});

/** The draft's models as the entries of their field. */
export const modelLines = (models: string) => models.split("\n").filter(Boolean);

/** The typed lines as models; null when a line is not `name` or `name = alias`. */
export function parseModels(typed: string): Model[] | null {
  const models: Model[] = [];
  for (const line of typed.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.split("=").map((part) => part.trim());
    if (parts.length > 2 || parts.some((part) => !part || /\s/.test(part))) return null;
    const [name, alias] = parts;
    models.push(alias && alias !== name ? { name, alias } : { name });
  }
  return models;
}

const GOOGLE = "https://generativelanguage.googleapis.com";

/** The address the server itself uses when none is set. A Codex key has none with a model list. */
const DEFAULT_URL: Partial<Record<Family, string>> = {
  claude: "https://api.anthropic.com",
  gemini: GOOGLE,
  interactions: GOOGLE,
  vertex: "https://aiplatform.googleapis.com",
  xai: "https://api.x.ai/v1",
  meta: "https://api.meta.ai/v1",
};

/** The provider's own address, shown in an empty address field. */
export const addressHint = (family: Family): string | undefined =>
  family === "codex" ? "https://api.openai.com/v1" : DEFAULT_URL[family];

/** Where a test asks: the typed address, else the provider's own, without a slash at its end. */
export const askedAddress = (family: Family, baseUrl: string) =>
  (baseUrl.trim() || DEFAULT_URL[family] || "").replace(/\/+$/, "");

/** The server drops a Codex or xAI key that has no address, so their forms ask for one. */
export const needsAddress = (family: Family) => family === "codex" || family === "xai";

/** A usable http(s) address with a host. */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.host !== "";
  } catch {
    return false;
  }
}

export const hasNewUrl = (draft: GroupDraft, stored: Group | undefined) =>
  !!stored && draft.baseUrl.trim() !== (stored["base-url"] ?? "");

/** Whether the form sends the group's secrets to another address, or through another proxy. */
export const isMoved = (draft: GroupDraft, stored: Group | undefined) =>
  hasNewUrl(draft, stored) ||
  (!!stored && !!draft.proxy && !isSameProxy(draft.proxy, proxyOf(stored)));

/** The server shows a stored address with a query or a password as `$secret`; sent back, it stays. */
const isMaskedUrl = (draft: GroupDraft, stored: Group | undefined) =>
  stored?.["base-url"] === "$secret" && !hasNewUrl(draft, stored);

/** Visits what `node` hides, a key by its `@id`, and rebuilds it with what `visit` returns. */
function mapHidden(
  node: unknown,
  visit: (path: string, shown: string) => unknown,
  at = "",
): unknown {
  if (typeof node === "string") return isMaskedProxy(node) ? visit(at, node) : node;
  if (!node || typeof node !== "object") return node;
  if (Array.isArray(node))
    return node.map((child, i) => mapHidden(child, visit, `${at}/${(child as Key)?.["@id"] ?? i}`));
  return Object.fromEntries(
    Object.entries(node).map(([name, child]) => [name, mapHidden(child, visit, `${at}/${name}`)]),
  );
}

/** A stored value the server masks and that is no key: a header, or the proxy of one key. */
type HiddenField = {
  path: string;
  name: string;
  /** The draft's key it is on. */ key?: number;
};

/** The fields the form always shows. A header can have the same name. */
const OWN_FIELD = /^\/((keys\/[^/]+\/)?(api-key|base-url)|proxy-url)$/;

/** What the server wants again, besides the keys, before it sends the group's traffic elsewhere. */
export function hiddenFields(draft: GroupDraft, stored: Group | undefined): HiddenField[] {
  if (!stored || !isMoved(draft, stored)) return [];
  const fields: HiddenField[] = [];
  mapHidden(stored, (path) => {
    const [, root, id] = path.split("/");
    const name = path.slice(path.lastIndexOf("/") + 1);
    const key = root === "keys" ? draft.keys.findIndex((k) => k.id === id) : undefined;
    if (!OWN_FIELD.test(path) && key !== -1) fields.push({ path, name, key });
  });
  return fields;
}

/** `resend`: the server drops a stored key rather than send it to an address it was not given for. */
type KeyErrors = { secret?: "required" | "spaces" | "resend"; weight?: true };
export type DraftErrors = {
  name?: true;
  baseUrl?: "required" | "invalid";
  models?: "required" | "invalid";
  keys?: KeyErrors[];
  proxy?: true;
  prices?: GroupPricesErrors;
  /** Paths of the hidden fields still to be typed. */
  hidden?: string[];
};

function keyErrors(key: KeyDraft, moved: boolean): KeyErrors {
  const secret = key.secret.trim();
  const errors: KeyErrors = {};
  if (secret === "$secret" || (!secret && !key.id)) errors.secret = "required";
  else if (/\s/.test(secret)) errors.secret = "spaces";
  else if (!secret && (moved || key.resend)) errors.secret = "resend";
  if (key.weight.trim() && !(/^\d+$/.test(key.weight.trim()) && Number(key.weight) <= MAX_WEIGHT))
    errors.weight = true;
  return errors;
}

export const MAX_WEIGHT = 1_000_000;

function addressError(
  draft: GroupDraft,
  stored: Group | undefined,
  isRequired: boolean,
): DraftErrors["baseUrl"] {
  const url = draft.baseUrl.trim();
  if (!url) return isRequired ? "required" : undefined;
  return isHttpUrl(url) || isMaskedUrl(draft, stored) ? undefined : "invalid";
}

/** Where an address leads, however its scheme, its case and a slash at its end are written. */
const placeOf = (address: string) => {
  const { host, pathname } = new URL(address);
  return host + pathname.replace(/\/+$/, "");
};

/**
 * Whether a group at `baseUrl` is asked for its models: the catalog is that of the provider's own
 * address, and another one serves what it lists or what the group names.
 */
export function asksModels(family: Family, baseUrl: string): boolean {
  const own = addressHint(family);
  if (!own) return true;
  const typed = baseUrl.trim();
  return isHttpUrl(typed) && placeOf(typed) !== placeOf(own);
}

/** The draft of a new group without the models typed into a field that is no longer shown. */
export const withShownModels = (family: Family, draft: GroupDraft): GroupDraft =>
  asksModels(family, draft.baseUrl) ? draft : { ...draft, models: "" };

/**
 * What keeps `draft` from being saved. `areModelsRequired` marks a group that must name the models
 * it serves: an OpenAI-compatible one, or one at an address without a model list. `stored` is the
 * group being edited, and `isAddressRequired` marks the families that must name an endpoint.
 */
export function draftErrors(
  draft: GroupDraft,
  areModelsRequired: boolean,
  stored?: Group,
  isAddressRequired = areModelsRequired,
): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.name.trim() && (!stored || stored.name)) errors.name = true;
  const baseUrl = addressError(draft, stored, isAddressRequired);
  if (baseUrl) errors.baseUrl = baseUrl;
  const models = parseModels(draft.models);
  if (!models) errors.models = "invalid";
  else if (areModelsRequired && !models.length) errors.models = "required";
  const keys = draft.keys.map((key) => keyErrors(key, isMoved(draft, stored)));
  if (keys.some((key) => key.secret || key.weight)) errors.keys = keys;
  const hidden = hiddenFields(draft, stored)
    .map(({ path }) => path)
    .filter((path) => /^(\$secret)?$/.test(draft.hidden?.[path]?.trim() ?? ""));
  if (hidden.length) errors.hidden = hidden;
  if (draft.proxy && proxyProblem(draft.proxy, proxyOf(stored), hasNewUrl(draft, stored)))
    errors.proxy = true;
  const prices = draft.prices && groupPricesErrors(draft.prices);
  if (prices) errors.prices = prices;
  return errors;
}

/** Sets a field, or drops it when it has no value, so an unset field stays unset. */
function put(target: Record<string, unknown>, field: string, value: unknown) {
  const isEmpty = value === "" || value === undefined || (Array.isArray(value) && !value.length);
  if (isEmpty) delete target[field];
  else target[field] = value;
}

/** The typed models; one the group already had keeps the fields this form does not show. */
function mergeModels(stored: Model[], typed: Model[]) {
  const left = [...stored];
  const take = (fits: (m: Model) => boolean) => {
    const at = left.findIndex(fits);
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  return typed.map((m) => {
    const known =
      take((s) => modelText(s) === modelText(m)) ?? take((s) => s.name === m.name) ?? {};
    const next: Model = { ...known, name: m.name };
    if (modelText(known) !== modelText(m)) put(next, "alias", m.alias);
    return next;
  });
}

function keyOf(stored: Key | undefined, was: KeyDraft | undefined, now: KeyDraft): Key {
  const key: Key = { ...stored };
  if (now.secret.trim()) key["api-key"] = now.secret.trim();
  if (now.weight.trim() !== (was?.weight ?? ""))
    put(key, "weight", now.weight.trim() ? Number(now.weight) : undefined);
  return key;
}

/**
 * `group` with what the form changed from `was` to `now`. A field the form left alone keeps the
 * value `group` has now, and a key someone else added since stays.
 */
export function applyDraft(group: Group, was: GroupDraft, now: GroupDraft): Group {
  const next: Group = { ...group };
  if (now.name.trim() !== was.name) put(next, "name", now.name.trim());
  if (now.baseUrl.trim() !== was.baseUrl) put(next, "base-url", now.baseUrl.trim());
  if (now.prefix.trim() !== was.prefix) put(next, "prefix", now.prefix.trim());
  if (now.proxy && was.proxy && !isSameProxy(now.proxy, was.proxy))
    put(next, "proxy-url", joinProxy(now.proxy, was.proxy));
  if (now.models !== was.models)
    put(next, "models", mergeModels(group.models ?? [], parseModels(now.models) ?? []));
  if (now.prices && !equal(now.prices, was.prices))
    put(next, "prices", storedGroupPrices(now.prices));
  const drafts = new Map(now.keys.map((key) => [key.id, key]));
  const known = new Map(was.keys.map((key) => [key.id, key]));
  const kept = (group.keys ?? []).flatMap((key) => {
    const id = key["@id"];
    const draft = drafts.get(id);
    if (draft) return [keyOf(key, known.get(id), draft)];
    return known.has(id) ? [] : [key];
  });
  const added = now.keys.filter((key) => !key.id).map((key) => keyOf(undefined, undefined, key));
  const all = { ...next, keys: [...kept, ...added] };
  if (!isMoved(now, group)) return all;
  return mapHidden(all, (path, shown) => now.hidden?.[path]?.trim() || shown) as Group;
}

/**
 * The draft of `from` once the server holds `to` instead: what was typed stays, the rest is `to`'s.
 * A secret was typed for one address and proxy, so when either moved the form shows the new one and
 * asks again.
 * A removed key comes back unless its `auth_index` proves it is still the one that was removed.
 */
export function rebaseDraft(from: Group, to: Group, draft: GroupDraft): GroupDraft {
  const was = draftOf(from);
  const now = draftOf(to);
  const hasOtherUrl = now.baseUrl !== was.baseUrl;
  const hasOtherProxy = !isSameProxy(proxyOf(from), proxyOf(to));
  const moved = hasOtherUrl || hasOtherProxy;
  const kept = (field: "name" | "prefix" | "models") =>
    draft[field] === was[field] ? now[field] : draft[field];
  const asked = (key: KeyDraft): KeyDraft =>
    moved && key.secret.trim() ? { ...key, secret: "", resend: true } : key;
  const indexOf = (group: Group, id: string | undefined) =>
    group.keys?.find((key) => key["@id"] === id)?.auth_index;
  const keys = now.keys.flatMap((key) => {
    const typed = draft.keys.find(({ id }) => id === key.id);
    const before = was.keys.find(({ id }) => id === key.id);
    if (typed)
      return [asked(typed.weight === before?.weight ? { ...typed, weight: key.weight } : typed)];
    const index = indexOf(from, key.id);
    return index && index === indexOf(to, key.id) ? [] : [key];
  });
  return {
    name: kept("name"),
    baseUrl: hasOtherUrl ? now.baseUrl : draft.baseUrl,
    prefix: kept("prefix"),
    proxy: hasOtherProxy ? now.proxy : draft.proxy,
    models: kept("models"),
    prices:
      draft.prices &&
      rebaseGroupPrices(groupPricesOf(from.prices), groupPricesOf(to.prices), draft.prices),
    keys: [...keys, ...draft.keys.filter((key) => !key.id).map(asked)],
    hidden: moved ? undefined : draft.hidden,
  };
}

/** The group a filled add form stores. */
export const newGroup = (draft: GroupDraft) =>
  applyDraft({}, { name: "", baseUrl: "", prefix: "", models: "", keys: [] }, draft);
