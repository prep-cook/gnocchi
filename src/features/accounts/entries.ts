// The rows of the grouped list, in one flat order for the virtualizer: each group's header, then
// its accounts unless it is folded.
import type { Row } from "../../lib/accountRows.ts";
import type { Step } from "../../lib/triage.ts";

type GroupEntry = {
  kind: "group";
  key: string;
  /** Its place in the whole list, which a windowed row says as `data-index`. */
  index: number;
  step: Step;
  count: number;
  isFolded: boolean;
};
/** `order` counts the listed accounts, which the arrow keys move between, past the headers. */
type AccountEntry = {
  kind: "account";
  key: string;
  index: number;
  row: Row;
  order: number;
};
export type Entry = GroupEntry | AccountEntry;
/** What the table is given: the entries in view, between spacers for those left out. */
export type Item = Entry | { kind: "spacer"; key: string; height: number };

/** A group with no account has no header. */
export function entriesOf(
  groups: ReadonlyMap<Step, Row[]>,
  folded: ReadonlySet<Step>,
): { entries: Entry[]; accountsAt: number[] } {
  const entries: Entry[] = [];
  /** Where each listed account is in `entries`, by its `order`. */
  const accountsAt: number[] = [];
  for (const [step, rows] of groups) {
    if (!rows.length) continue;
    const isFolded = folded.has(step);
    const index = entries.length;
    const count = rows.length;
    entries.push({ kind: "group", key: `group:${step}`, index, step, count, isFolded });
    if (isFolded) continue;
    for (const row of rows) {
      const at = entries.length;
      entries.push({ kind: "account", key: row.key, index: at, row, order: accountsAt.length });
      accountsAt.push(at);
    }
  }
  return { entries, accountsAt };
}

/** Where to find an account: its own row, or its group's header while the group is folded. */
export function whereIs(
  id: string,
  entries: readonly Entry[],
  groups: ReadonlyMap<Step, Row[]>,
): { index: number; step?: Step } | null {
  const index = entries.findIndex((e) => e.kind === "account" && e.row.id === id);
  if (index >= 0) return { index };
  for (const [step, rows] of groups)
    if (rows.some((r) => r.id === id))
      return { index: entries.findIndex((e) => e.kind === "group" && e.step === step), step };
  return null;
}

/**
 * The entries to draw: those in view and the `held` accounts (by id) wherever they are, since a row
 * that is not drawn cannot keep focus.
 */
export function withHeld(
  inView: readonly number[],
  entries: readonly Entry[],
  held: readonly string[],
): number[] {
  const kept = entries.flatMap((e) =>
    e.kind === "account" && held.includes(e.row.id) ? [e.index] : [],
  );
  return [...new Set([...inView, ...kept])].sort((a, b) => a - b);
}

/** A drawn entry and where it starts and ends in the scroller. */
type Drawn = { index: number; start: number; end: number };

/** The table's rows: the drawn entries in a list `size` high from `top`, spacers for the rest. */
export function itemsOf(
  entries: readonly Entry[],
  drawn: readonly Drawn[],
  top: number,
  size: number,
): Item[] {
  const items: Item[] = [];
  // Heights are counted inside the list, so entries that touch leave no rounding error between.
  let at = 0;
  const fillTo = (to: number, key: string) => {
    if (to > at) items.push({ kind: "spacer", key, height: to - at });
  };
  for (const { index, start, end } of drawn) {
    fillTo(start - top, `spacer:${index}`);
    items.push(entries[index]);
    at = end - top;
  }
  fillTo(size, "spacer:end");
  return items;
}
