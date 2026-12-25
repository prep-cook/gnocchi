// A long table's rows for the virtualizer: those in view between spacers for those left out.

/** A row with its place in the whole list, or (`row` null) a spacer `height` pixels tall. */
export type Item<R> = { key: string; row: R | null; index: number; height: number };

/**
 * The places to draw: those in view and the `held` rows (by key) wherever they are, since a row
 * that is not drawn cannot keep focus.
 */
export function withHeld(inView: readonly number[], keys: string[], held: readonly string[]) {
  const kept = held.map((key) => keys.indexOf(key)).filter((i) => i >= 0);
  return [...new Set([...inView, ...kept])].sort((a, b) => a - b);
}

/** A drawn row and where it starts and ends in the scroller. */
type Drawn = { index: number; start: number; end: number };

/** The drawn rows of a list `size` high from `top`, with spacers for the rest. */
export function itemsOf<R>(
  rows: R[],
  keys: string[],
  drawn: readonly Drawn[],
  { top, size }: { top: number; size: number },
): Item<R>[] {
  const items: Item<R>[] = [];
  // Heights are counted inside the list, so rows that touch leave no rounding error between.
  let at = 0;
  const fillTo = (to: number, key: string) => {
    if (to > at) items.push({ key, row: null, index: -1, height: to - at });
  };
  for (const { index, start, end } of drawn) {
    if (index >= rows.length) continue;
    fillTo(start - top, `spacer:${index}`);
    items.push({ key: keys[index], row: rows[index], index, height: 0 });
    at = end - top;
  }
  fillTo(size, "spacer:end");
  return items;
}
