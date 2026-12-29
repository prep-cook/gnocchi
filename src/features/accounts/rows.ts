import { wordsMatcher } from "../../lib/search.ts";
import { rowKey, type Row } from "../../lib/accountRows.ts";
import type {
  Credential,
  CredentialFields,
  CredentialSettings,
} from "../../lib/api/credentials.ts";
import { searchName } from "../../lib/credentials.ts";
import {
  isSameProxy,
  joinProxy,
  noProxy,
  proxyProblem,
  splitProxy,
  type ProxyFields,
} from "../../lib/proxyAddress.ts";
import { stepOf } from "../../lib/triage.ts";

/**
 * A test for the rows that show every word of `search`, ignoring case: name, email, note, file,
 * provider and plan, and the server's message, so "codex pro" or "429" finds what the list shows.
 */
export function rowMatcher(search: string) {
  const has = wordsMatcher(search);
  return (row: Row) => {
    const a = row.account;
    return has([
      row.name,
      a.email,
      a.note,
      a.name,
      searchName(row.provider),
      row.view.plan,
      row.view.state.detail,
    ]);
  };
}

/** The states the list can be narrowed to, in the order it sorts them. */
export const stateFilters = ["act", "wait", "serving", "off"] as const;
export type StateFilter = (typeof stateFilters)[number];

/** The filter that the address names; "" shows every state. */
export const stateFilterOf = (value?: string): StateFilter | "" =>
  stateFilters.find((s) => s === value) ?? "";

/** Ready with a low quota is still ready, so it counts and sorts among the ready ones. */
function filterOf(r: Row): StateFilter {
  const step = stepOf(r.view);
  return step === "low" ? "serving" : step;
}

export const isIn = (r: Row, filter: StateFilter | "") => !filter || filterOf(r) === filter;

// Subtraction would make NaN of two unknown (infinite) values.
const compare = (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0);
const placeOf = (r: Row) => stateFilters.indexOf(filterOf(r));

/**
 * What tells apart the accounts of one provider that share a name, by row key: the plan where
 * theirs all differ, else the file name.
 */
export function tellApart(rows: Row[]): ReadonlyMap<string, string> {
  const named = new Map<string, Row[]>();
  for (const r of rows) {
    const name = `${r.provider}\u0000${r.name}`;
    named.set(name, [...(named.get(name) ?? []), r]);
  }
  const apart = new Map<string, string>();
  for (const same of named.values()) {
    if (same.length < 2) continue;
    const plans = new Set(same.map((r) => r.view.plan).filter(Boolean));
    const byPlan = plans.size === same.length;
    for (const r of same) apart.set(r.key, byPlan ? r.view.plan : r.account.name);
  }
  return apart;
}

/** What needs handling first, then what comes back, the soonest first, then by name. */
export const compareRows = (a: Row, b: Row) =>
  placeOf(a) - placeOf(b) ||
  (filterOf(a) === "wait"
    ? compare(a.view.state.until ?? Infinity, b.view.state.until ?? Infinity)
    : 0) ||
  a.name.localeCompare(b.name);

/** The write under way: the button that started it, and the keys of the accounts it is for. */
export type UnderWay = { id: string; keys: ReadonlySet<string> };

/** Whether the write is of the button `id`, and for one of `keys` when they are given. */
export const isFor = (write: UnderWay, id: string, keys?: ReadonlySet<string>) =>
  write.id === id && (!keys || [...keys].some((key) => write.keys.has(key)));

// Accounts that share one file change together: a delete removes the file. A runtime-only
// account has no file and stands alone.
const fileOf = (r: Row) =>
  r.account.runtime_only ? `\u0000${r.key}` : r.account.path || r.account.name;

/** The selection with `ids` added or taken out; what the list does not show stays as it is. */
export function tick(selected: ReadonlySet<string>, ids: string[], isOn: boolean): Set<string> {
  const next = new Set(selected);
  for (const key of ids)
    if (isOn) next.add(key);
    else next.delete(key);
  return next;
}

/** How many of `keys` are not among the ids of the rows shown. */
export const notShown = (keys: ReadonlySet<string>, shown: string[]) =>
  keys.size - shown.filter((id) => keys.has(id)).length;

/** Every file that holds a selected account, as all of that file's accounts. */
export function reach(rows: Row[], selected: ReadonlySet<string>): Row[][] {
  const files = new Map<string, Row[]>();
  for (const r of rows) {
    const f = fileOf(r);
    const group = files.get(f);
    if (group) group.push(r);
    else files.set(f, [r]);
  }
  return [...files.values()].filter((g) => g.some((r) => selected.has(r.key)));
}

/**
 * The accounts to switch to `disabled`: in every reached file where a selected account is not
 * yet in that state, each account not yet in it, so a shared file never ends half switched.
 */
export function toSwitch(files: Row[][], selected: ReadonlySet<string>, disabled: boolean) {
  const differs = (r: Row) => !!r.account.disabled !== disabled;
  return files
    .filter((g) => g.some((r) => selected.has(r.key) && differs(r)))
    .flat()
    .filter(differs);
}

/** The account to name for each file of `rows`: the selected one, whose id the write carries. */
export function onePerFile(rows: Row[], selected: ReadonlySet<string>): Credential[] {
  const named = new Map<string, Row>();
  for (const r of rows) {
    const held = named.get(fileOf(r));
    if (!held || (!selected.has(held.key) && selected.has(r.key))) named.set(fileOf(r), r);
  }
  return [...named.values()].map((r) => r.account);
}

/** How many a delete's question names of each kind. */
export const NAMED = 5;

/**
 * The files of a delete as its question names them: up to 5 accounts, and how many `more` go. The
 * files that also hold an account nobody selected come first, so the question names those.
 */
export function namedFiles(files: Row[][], selected: ReadonlySet<string>) {
  const hasOther = (g: Row[]) => Number(g.some((r) => !selected.has(r.key)));
  const named: Row[][] = [];
  let room = NAMED;
  for (const g of [...files].sort((a, b) => hasOther(b) - hasOther(a))) {
    if (!room) break;
    named.push(g.slice(0, room));
    room -= Math.min(room, g.length);
  }
  return { named, more: files.flat().length - named.flat().length };
}

/** The document hash of each selected account as it was when it was selected, by row key. */
export type Picked = ReadonlyMap<string, string | undefined>;

/** `picked` for the current selection: what is newly selected gets what `shown` says of it now. */
export function pickShown<T>(
  picked: ReadonlyMap<string, T>,
  selected: ReadonlySet<string>,
  shown: () => ReadonlyMap<string, T>,
): ReadonlyMap<string, T | undefined> {
  if (picked.size === selected.size && [...selected].every((key) => picked.has(key))) return picked;
  const now = shown();
  return new Map(
    [...selected].map((key) => [key, picked.has(key) ? picked.get(key) : now.get(key)]),
  );
}

export const pickHashes = (picked: Picked, rows: Row[], selected: ReadonlySet<string>): Picked =>
  pickShown(picked, selected, () => new Map(rows.map((r) => [r.key, r.account.document_hash])));

/**
 * `picked` without `keys`: what is selected of them is picked anew from what the list shows. For
 * what this page wrote itself, or what a refusal has just shown anew.
 */
export function dropPicked<T>(picked: ReadonlyMap<string, T>, keys: Iterable<string>) {
  const gone = new Set(keys);
  return new Map([...picked].filter(([key]) => !gone.has(key)));
}

export const unpick = (picked: Picked, accounts: Credential[]): Picked =>
  dropPicked(picked, accounts.map(rowKey));

/** `rows` with the selected accounts naming the documents they were selected with. */
export const asPicked = (rows: Row[], picked: Picked): Row[] =>
  rows.map((r) =>
    picked.has(r.key) ? { ...r, account: { ...r.account, document_hash: picked.get(r.key) } } : r,
  );

const numberFields = ["priority", "weight", "request_retry"] as const;
type NumberField = (typeof numberFields)[number];

/** What the list leaves out of an account; of the headers the names, as their values are masked. */
export type Own = { proxy: ProxyFields; prefix: string; headers: string[]; excluded: string[] };

export const ownOf = (detail: CredentialSettings): Own => ({
  proxy: splitProxy(detail.proxy_url ?? ""),
  prefix: detail.prefix ?? "",
  headers: Object.keys(detail.headers),
  excluded: detail.excluded_models,
});

const hasOwnSettings = ({ proxy, prefix, headers, excluded }: Own) =>
  !!(proxy.address || prefix || headers.length || excluded.length);

/** A header being added; `row` tells it from the others. */
export type NewHeader = { row: number; name: string; value: string };

/** One with a name or a value alone, which cannot be sent. */
export const isHalf = (h: NewHeader) => !h.name.trim() !== !h.value.trim();

/** The panel's fields form: texts, and whole numbers or null for "not set". */
export type FieldValues = {
  note: string;
  prefix: string;
  proxy: ProxyFields;
  /** New values of stored headers by name, "" removing one; a header not here stays. */
  headers: Readonly<Record<string, string>>;
  added: readonly NewHeader[];
  excluded: readonly string[];
} & Record<NumberField, number | null>;

export const fieldsOf = (a: Credential, own?: Own): FieldValues => ({
  note: a.note ?? "",
  priority: a.priority ?? null,
  weight: a.weight ?? null,
  request_retry: a.request_retry ?? null,
  prefix: own?.prefix ?? "",
  proxy: own?.proxy ?? noProxy,
  headers: {},
  added: [],
  excluded: own?.excluded ?? [],
});

/** The headers to show as stored: one with an edit stays, though another operator removed it. */
export const headerNames = (own: Own, { headers }: FieldValues) => [
  ...new Set([...own.headers, ...Object.keys(headers)]),
];

/** The headers as the server merges them: an empty value removes one. */
const headerEdits = ({ headers, added }: FieldValues): Record<string, string> =>
  Object.fromEntries(
    [
      ...Object.entries(headers),
      ...added.filter((h) => h.name.trim()).map((h) => [h.name, h.value]),
    ].map(([name, value]) => [name.trim(), value.trim()]),
  );

/** Only operator edits are sent. */
export function fieldPatch(saved: FieldValues, values: FieldValues): CredentialFields {
  const patch: CredentialFields = {};
  if (values.note.trim() !== saved.note.trim()) patch.note = values.note.trim();
  for (const k of numberFields) {
    // An emptied field clears the override (the server deletes the key on null).
    if (values[k] !== saved[k]) patch[k] = values[k];
  }
  if (values.prefix.trim() !== saved.prefix.trim()) patch.prefix = values.prefix.trim() || null;
  if (!isSameProxy(values.proxy, saved.proxy))
    patch.proxy_url = joinProxy(values.proxy, saved.proxy) || null;
  if (values.excluded.join("\n") !== saved.excluded.join("\n"))
    patch.excluded_models = values.excluded.length ? values.excluded : null;
  const was = headerEdits(saved);
  const headers = Object.entries(headerEdits(values)).filter(([name, v]) => was[name] !== v);
  if (headers.length) patch.headers = Object.fromEntries(headers);
  return patch;
}

/** The fields that can say why they were not saved, by the name the server knows them by. */
const ownFields = {
  proxy_url: "proxy",
  prefix: "prefix",
  headers: "headers",
  excluded_models: "excluded",
} as const;
export type OwnField = (typeof ownFields)[keyof typeof ownFields];

/**
 * What keeps the form from being sent, or with `message` what the server refused; `header` where it
 * named one of those sent.
 */
export type FieldError = { field: OwnField; header?: string; message?: string };

/**
 * The refusal of `sent` at the field its pointer names, such as `/proxy_url` or `/headers/X-Team`;
 * undefined where the form, which holds `now`, has no such field any more.
 */
export function refusalAt(
  pointer: string | undefined,
  message: string,
  sent: FieldValues,
  now: FieldValues,
): FieldError | undefined {
  const [, name = "", member = ""] = pointer?.split("/") ?? [];
  if (!Object.hasOwn(ownFields, name)) return undefined;
  const field = ownFields[name as keyof typeof ownFields];
  if (field !== "headers") return { field, message };
  const named = member.replaceAll("~1", "/").replaceAll("~0", "~").toLowerCase();
  const header = Object.keys(headerEdits(sent)).find((h) => h.toLowerCase() === named);
  const left = Object.keys(headerEdits(now));
  const isShown = header === undefined ? left.length > 0 : left.includes(header);
  return isShown ? { field, header, message } : undefined;
}

/**
 * The fields form: what is typed, the account whose document it was filled from, and what was read
 * of that document; `own` is absent until it is.
 */
export type Draft = {
  account: Credential;
  own?: Own;
  values: FieldValues;
  error?: FieldError;
};

export const draftOf = (account: Credential, own?: Own): Draft => ({
  account,
  own,
  values: fieldsOf(account, own),
});

/** The edits of a draft. */
export const draftPatch = (d: Draft) => fieldPatch(fieldsOf(d.account, d.own), d.values);

/** Whether something is typed, be it a half of a header that cannot be sent yet. */
export const isEdited = (d: Draft) =>
  Object.keys(draftPatch(d)).length > 0 || d.values.added.some(isHalf);

/** Whether the folded part has something to show. */
export const hasMore = (d: Draft) =>
  (!!d.own && hasOwnSettings(d.own)) ||
  d.values.added.length > 0 ||
  Object.keys(draftPatch(d)).some((name) => Object.hasOwn(ownFields, name));

/** The first field that cannot be sent as typed. */
export function invalidField({ own, values }: Draft): OwnField | undefined {
  if (proxyProblem(values.proxy, own?.proxy ?? noProxy)) return "proxy";
  if (values.added.some(isHalf)) return "headers";
  return undefined;
}

/** Each field of the form, but the headers, by the name it is sent under. */
const sentAs = {
  note: "note",
  priority: "priority",
  weight: "weight",
  request_retry: "request_retry",
  prefix: "prefix",
  proxy: "proxy_url",
  excluded: "excluded_models",
} as const;

/**
 * The draft on another state of its account: what was typed since `before` stays, the other
 * fields follow the account.
 */
export function redraft(
  draft: Draft,
  account: Credential,
  before: FieldValues = fieldsOf(draft.account, draft.own),
  own: Own | undefined = draft.own,
): Draft {
  const typed = fieldPatch(before, draft.values);
  const values: Record<string, unknown> = fieldsOf(account, own);
  for (const [field, name] of Object.entries(sentAs))
    if (name in typed) values[field] = draft.values[field as keyof FieldValues];
  values.headers = Object.fromEntries(
    Object.entries(draft.values.headers).filter(([name, v]) => before.headers[name] !== v),
  );
  // A row that was sent is stored now; one typed in since is another object.
  values.added = draft.values.added.filter((h) => !before.added.includes(h));
  return { account, own, values: values as FieldValues };
}

/** `others`: the ids of what else can be selected, the key groups. */
export function pruneSelection(
  rows: Row[],
  selected: Set<string>,
  others: string[] = [],
): Set<string> {
  if (!selected.size) return selected;
  const keys = new Set([...rows.map((r) => r.key), ...others]);
  const kept = new Set([...selected].filter((key) => keys.has(key)));
  return kept.size === selected.size ? selected : kept;
}
