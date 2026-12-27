// What a provider's card lists, in which order, and how much of it it draws.
import { providerName } from "../../components/keyFamilies.ts";
import { withHeld } from "../../components/windowed.ts";
import type { Row } from "../../lib/accountRows.ts";
import { entryId, showOf, type Entry } from "../../lib/providerGroups.ts";
import { wordsMatcher } from "../../lib/search.ts";
import { keyStepOf, type KeyStep } from "../../lib/triage.ts";
import { compareRows, isIn, rowMatcher, type StateFilter } from "./rows.ts";

/** A row of a card: an account, or an API key group. */
export type Item = Record<string, unknown> & {
  id: string;
  /** What `open` names in the address for this row. */
  open: string;
} & ({ row: Row; entry?: undefined } | { entry: Entry; row?: undefined });

const accountItem = (row: Row): Item => ({ id: row.key, open: row.id, row });
const keyItem = (entry: Entry): Item => {
  const id = entryId(entry);
  return { id, open: id, entry };
};

/** Signed-in accounts, or API key groups. */
export const typeFilters = ["account", "key"] as const;
export type TypeFilter = (typeof typeFilters)[number];

/** The type that the address names; "" shows both. */
export const typeFilterOf = (value?: string): TypeFilter | "" =>
  typeFilters.find((type) => type === value) ?? "";

export type Filter = { q?: string; type?: TypeFilter | ""; state?: StateFilter | "" };

const keyOrder: KeyStep[] = ["act", "wait", "partly", "serving", "unknown", "off"];
const keyStep = (e: Entry) => keyStepOf(showOf(e));
const compareKeys = (a: Entry, b: Entry) =>
  keyOrder.indexOf(keyStep(a)) - keyOrder.indexOf(keyStep(b)) || a.name.localeCompare(b.name);

/** Every key, some keys or some requests fail, or the group cannot serve, now or at all. */
const isFailing = (e: Entry) =>
  ["act", "wait", "partly"].includes(keyStep(e)) || showOf(e) === "errors";
const isHeldBack = (row: Row) => isIn(row, "act") || isIn(row, "wait");

/** A key group serves as an account does; one that no report speaks of is in no state. */
function isKeyIn(e: Entry, state: StateFilter | "") {
  if (!state) return true;
  const step = keyStep(e);
  return state === (step === "partly" ? "serving" : step);
}

/**
 * The rows of one provider that the search and the filters leave, problems first: accounts
 * that need a person or wait, key groups with failures, then the other accounts and key groups.
 */
export function itemsOf(rows: Row[], entries: Entry[], filter: Filter): Item[] {
  const { q = "", type = "", state = "" } = filter;
  const isRowMatch = rowMatcher(q);
  const has = wordsMatcher(q);
  const isKeyMatch = (e: Entry) => has([e.name, providerName(e.family), e.group["base-url"]]);
  const accounts = rows
    .filter((r) => type !== "key" && isIn(r, state) && isRowMatch(r))
    .sort(compareRows);
  const keys = entries
    .filter((e) => type !== "account" && isKeyIn(e, state) && isKeyMatch(e))
    .sort(compareKeys);
  return [
    ...accounts.filter(isHeldBack).map(accountItem),
    ...keys.filter(isFailing).map(keyItem),
    ...accounts.filter((r) => !isHeldBack(r)).map(accountItem),
    ...keys.filter((e) => !isFailing(e)).map(keyItem),
  ];
}

const FIRST_ROWS = 10;
const MORE_ROWS = 50;

/** How many rows a card draws after `presses` of the button under it. */
export const limitOf = (presses: number) => FIRST_ROWS + presses * MORE_ROWS;

/** How many of the `rest` rows one press of that button draws. */
export const nextOf = (rest: number) => Math.min(rest, MORE_ROWS);

/**
 * The first `limit` rows, and the `held` ones (by id) wherever they are: the open and the focused
 * row, which would lose focus if a poll moved it past the limit.
 */
export function drawnOf(items: Item[], limit: number, held: string[]): Item[] {
  const first = items.slice(0, limit).map((_, i) => i);
  const ids = items.map((item) => item.id);
  return withHeld(first, ids, held).map((i) => items[i]);
}

/**
 * Of a card's drawn rows, those of the first paint: the `inView` first ones, and the open one, so
 * that the focus finds it where its details close before the other rows stand.
 */
export const paintedOf = <T extends { isOpen: boolean }>(drawn: T[], inView: number) =>
  drawn.filter((item, at) => at < inView || item.isOpen);

/** A card's header checkbox, which speaks for every row the card lists, drawn or not. */
export function headerState(listed: string[], selected: ReadonlySet<string>) {
  const ticked = listed.filter((id) => selected.has(id)).length;
  if (!ticked) return false;
  return ticked === listed.length ? true : ("indeterminate" as const);
}
