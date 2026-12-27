import { wordsMatcher } from "../../lib/search.ts";
import { rowKey, type Row } from "../../lib/accountRows.ts";
import type { Credential, CredentialFields } from "../../lib/api/credentials.ts";
import { planName, searchName } from "../../lib/credentials.ts";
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
      a.id_token?.plan_type,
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
    const plans = new Set(same.map((r) => planName(r.account)).filter(Boolean));
    const byPlan = plans.size === same.length;
    for (const r of same) apart.set(r.key, byPlan ? planName(r.account) : r.account.name);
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

/** The panel's fields form: the note, and whole numbers or null for "not set". */
export type FieldValues = { note: string } & Record<NumberField, number | null>;

export const fieldsOf = (a: Credential): FieldValues => ({
  note: a.note ?? "",
  priority: a.priority ?? null,
  weight: a.weight ?? null,
  request_retry: a.request_retry ?? null,
});

/** Only operator edits are sent. */
export function fieldPatch(saved: FieldValues, values: FieldValues): CredentialFields {
  const patch: CredentialFields = {};
  if (values.note.trim() !== saved.note.trim()) patch.note = values.note.trim();
  for (const k of numberFields) {
    // An emptied field clears the override (the server deletes the key on null).
    if (values[k] !== saved[k]) patch[k] = values[k];
  }
  return patch;
}

/** The fields form: what is typed, and the account whose document it was filled from. */
export type Draft = { account: Credential; values: FieldValues };

export const draftOf = (account: Credential): Draft => ({ account, values: fieldsOf(account) });

/** The edits of a draft. */
export const draftPatch = (d: Draft) => fieldPatch(fieldsOf(d.account), d.values);

/**
 * The draft on another state of its account: what was typed since `before` stays, the other
 * fields follow the account.
 */
export function redraft(
  draft: Draft,
  account: Credential,
  before: FieldValues = fieldsOf(draft.account),
): Draft {
  const typed = fieldPatch(before, draft.values);
  const values: Record<string, unknown> = fieldsOf(account);
  for (const k of ["note", ...numberFields] as const) if (k in typed) values[k] = draft.values[k];
  return { account, values: values as FieldValues };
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
