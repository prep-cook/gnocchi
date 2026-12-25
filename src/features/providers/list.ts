// The Provider keys list as Accounts filters its own: by family, by status, by a search, and the
// inbox views (the groups that need attention, or every group).
import { matchesWords } from "../../lib/search.ts";
import { familyName } from "../../components/keyFamilies.ts";
import { showOf, shows, type Entry, type Family, type Show } from "../../lib/providerGroups.ts";

export const isShow = (value: string | undefined): value is Show => shows.includes(value as Show);

/** The inbox views: groups that cannot serve in full (the default, as on Accounts), or every group. */
export type View = "needs" | "all";

/** The filters in the hash: family ("" is every family), view, status ("" is any) and search. */
export type Filters = { provider: Family | ""; view: View; show: Show | ""; search: string };

/** The hash once the add form closes: a group just added is in the list whatever was filtered. */
export const closedAdding = (isAdded: boolean) => ({
  add: undefined,
  ...(isAdded && { list: "all", provider: undefined, show: undefined, q: undefined }),
});

/** Name or endpoint contains every word of `search`, ignoring case. */
function matches(entry: Entry, search: string) {
  return matchesWords([entry.name, entry.group["base-url"], familyName(entry.family)], search);
}

/** Groups of the family that match the search and the status, before the view. */
export const inScope = (entries: Entry[], f: Omit<Filters, "view">) =>
  entries.filter(
    (e) =>
      (!f.provider || e.family === f.provider) &&
      (!f.show || showOf(e) === f.show) &&
      matches(e, f.search),
  );

export const inView = (entries: Entry[], view: View) =>
  view === "all" ? entries : entries.filter((e) => showOf(e) !== "ready");

/** How many of `entries` each key holds, `keyOf` naming an entry's key. */
export function countBy<K extends string>(entries: Entry[], keyOf: (e: Entry) => K) {
  const counts = new Map<K, number>();
  for (const e of entries) counts.set(keyOf(e), (counts.get(keyOf(e)) ?? 0) + 1);
  return counts;
}
