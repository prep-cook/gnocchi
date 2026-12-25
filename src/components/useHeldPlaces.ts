// Keeps the operator's place in a list grouped by lib/triage.ts while its rows change state: the
// one that is open or has focus stays where it is, and focus stays on it.
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from "react";
import type { Row } from "../lib/accountRows.ts";
import { placesOf } from "../lib/triage.ts";

/** What a list holds places for: the attribute its rows carry their id in, and the places. */
type Kind<T, P> = {
  attribute: "data-account" | "data-group";
  /** The rows in `held` (by id) keep the place they had in `before`. */
  placesOf: (rows: T[], before?: P, held?: readonly string[]) => P;
};

/**
 * The id of the row that has focus, "" for none. Not state: moving focus draws nothing, and
 * what needs the id reads it when it is drawn for another reason.
 */
function focusStore() {
  let id = "";
  return {
    get: () => id,
    set: (next: string) => {
      id = next;
    },
  };
}
export type FocusStore = ReturnType<typeof focusStore>;

const never = () => () => {};
/** The id of the row with focus as of this render; a change of it causes none. */
export const useFocused = (focus: FocusStore) => useSyncExternalStore(never, focus.get);

/**
 * Each row's place, and the props of the element around the list, whose rows carry the attribute.
 * A held row is placed anew with the first change of the list after it is let go, never at the
 * moment it is let go: the press that takes focus away must not move what it lands on. `held` is
 * the rows kept at the last change, which a list that shows only its first rows must keep too;
 * `focus` tells one that draws only the rows in view which other row to draw.
 */
export function useHeldList<T, P>({ attribute, placesOf }: Kind<T, P>, rows: T[], openId = "") {
  const [focus] = useState(focusStore);
  const focused = useFocused(focus);
  const [placed, setPlaced] = useState(() => ({
    rows,
    places: placesOf(rows),
    held: [] as string[],
  }));
  let { places, held } = placed;
  if (placed.rows !== rows) {
    held = [openId, focused].filter(Boolean);
    places = placesOf(rows, places, held);
    setPlaced({ rows, places, held });
  }
  const list = useRef<HTMLElement>(null);
  // A row's own button goes away when it has done its work (Enable), and focus with it, without a
  // blur event: the row takes the focus.
  useLayoutEffect(() => {
    const id = focus.get();
    if (!id || document.activeElement !== document.body) return;
    const row = list.current?.querySelector<HTMLElement>(`[${attribute}="${CSS.escape(id)}"]`);
    (row?.tabIndex === 0 ? row : row?.querySelector<HTMLElement>("a, button"))?.focus({
      preventScroll: true,
    });
  });
  const listProps = {
    ref: list,
    onFocus: (event: FocusEvent<HTMLElement>) =>
      focus.set(event.target.closest(`[${attribute}]`)?.getAttribute(attribute) ?? ""),
    onBlur: (event: FocusEvent<HTMLElement>) => {
      // Leaving the browser window blurs the row too, but the row still has the page's focus.
      const next = event.relatedTarget ?? document.activeElement;
      if (!event.currentTarget.contains(next)) focus.set("");
    },
  };
  return { places, held, focus, listProps };
}

const accounts: Kind<Row, ReturnType<typeof placesOf>> = { attribute: "data-account", placesOf };
export const useHeldPlaces = (rows: Row[], openId = "") => useHeldList(accounts, rows, openId);
