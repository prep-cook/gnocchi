// The Provider keys list as Accounts makes its own: the groups that the family, the status and the
// search leave, listed by what each one asks of the operator (lib/triage.ts).
import { matchesWords } from "../../lib/search.ts";
import { familyName } from "../../components/keyFamilies.ts";
import {
  entryId,
  showOf,
  shows,
  type Entry,
  type Family,
  type Show,
} from "../../lib/providerGroups.ts";
import { keyStepOf, keySteps, type KeyStep } from "../../lib/triage.ts";

export const isShow = (value: string | undefined): value is Show => shows.includes(value as Show);

/** The filters in the hash: family ("" is every family), status ("" is any) and search. */
export type Filters = { provider: Family | ""; show: Show | ""; search: string };

/** The hash once the add form closes: a group just added is in the list whatever was filtered. */
export const closedAdding = (isAdded: boolean) => ({
  add: undefined,
  ...(isAdded && { provider: undefined, show: undefined, q: undefined }),
});

/** The group as it was when it got its place in the list, and its status then. */
type Place = { entry: Entry; show: Show };
type Places = ReadonlyMap<string, Place>;

/** Each group's place by its id. The groups in `held` keep the place they had in `before`. */
export function placesOf(
  entries: Entry[],
  before: Places = new Map(),
  held: readonly string[] = [],
): Places {
  return new Map(
    entries.map((entry): [string, Place] => {
      const id = entryId(entry);
      const kept = held.includes(id) ? before.get(id) : undefined;
      return [id, kept ?? { entry, show: showOf(entry) }];
    }),
  );
}

/** Name or endpoint contains every word of `search`, ignoring case. */
function matches(entry: Entry, search: string) {
  return matchesWords([entry.name, entry.group["base-url"], familyName(entry.family)], search);
}

/** Groups of the family that match the search and status, as they are or as they were listed. */
export const inScope = (entries: Entry[], f: Filters, places: Places = new Map()) =>
  entries.filter((e) => {
    const was = places.get(entryId(e));
    return (
      (!f.provider || e.family === f.provider) &&
      (!f.show || showOf(e) === f.show || was?.show === f.show) &&
      (matches(e, f.search) || (!!was && matches(was.entry, f.search)))
    );
  });

/**
 * A row of the table: a header with the key groups under it, listed or folded away, or a key
 * group. `order` counts the key groups listed.
 */
export type Item =
  | { kind: "step"; key: string; step: KeyStep; ids: string[]; isFolded: boolean }
  | { kind: "entry"; key: string; entry: Entry; order: number };

/** The key groups under their headers, in the config's order; a folded header stands alone. */
export function itemsOf(
  entries: Entry[],
  places: Places = placesOf(entries),
  folded: ReadonlySet<KeyStep> = new Set(),
): Item[] {
  let order = 0;
  return keySteps.flatMap((step): Item[] => {
    const own = entries.filter(
      (e) => keyStepOf(places.get(entryId(e))?.show ?? showOf(e)) === step,
    );
    if (!own.length) return [];
    const isFolded = folded.has(step);
    const rows = isFolded ? [] : own;
    return [
      { kind: "step", key: `step:${step}`, step, ids: own.map(entryId), isFolded },
      ...rows.map((entry): Item => ({
        kind: "entry",
        key: entryId(entry),
        entry,
        order: order++,
      })),
    ];
  });
}

/** How many of `entries` each key holds, `keyOf` naming an entry's key. */
export function countBy<K extends string>(entries: Entry[], keyOf: (e: Entry) => K) {
  const counts = new Map<K, number>();
  for (const e of entries) counts.set(keyOf(e), (counts.get(keyOf(e)) ?? 0) + 1);
  return counts;
}
