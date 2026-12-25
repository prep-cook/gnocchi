// Keeps the operator's place in a list grouped by lib/triage.ts while the accounts change state:
// the account that is open or has focus stays where it is, and focus stays on its row.
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from "react";
import type { Row } from "../lib/accountRows.ts";
import { placesOf } from "../lib/triage.ts";

const accountAt = (target: Element) =>
  target.closest<HTMLElement>("[data-account]")?.dataset.account ?? "";

/**
 * The id of the account that has focus, "" for none. Not state: moving focus draws nothing, and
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
/** The account with focus as of this render; a change of it causes none. */
export const useFocused = (focus: FocusStore) => useSyncExternalStore(never, focus.get);

/**
 * Each row's place, and the props of the element around the list, whose rows carry `data-account`.
 * A held account is placed anew with the first change of the list after it is let go, never at the
 * moment it is let go: the press that takes focus away must not move what it lands on. `held` is
 * the accounts kept at the last change, which a list that shows only its first rows must keep too;
 * `focus` tells one that draws only the rows in view which other row to draw.
 */
export function useHeldPlaces(rows: Row[], openId = "") {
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
    const row = list.current?.querySelector<HTMLElement>(`[data-account="${CSS.escape(id)}"]`);
    (row?.tabIndex === 0 ? row : row?.querySelector<HTMLElement>("a, button"))?.focus({
      preventScroll: true,
    });
  });
  const listProps = {
    ref: list,
    onFocus: (event: FocusEvent<HTMLElement>) => focus.set(accountAt(event.target)),
    onBlur: (event: FocusEvent<HTMLElement>) => {
      // Leaving the browser window blurs the row too, but the row still has the page's focus.
      const next = event.relatedTarget ?? document.activeElement;
      if (!event.currentTarget.contains(next)) focus.set("");
    },
  };
  return { places, held, focus, listProps };
}
