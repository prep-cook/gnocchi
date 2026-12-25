import { useEffect, useRef, useState } from "react";
import { focusAfter } from "./rowFocus.ts";

type Shown = { key: string; group: string };
type Acted = Shown & { before: string[] };

/**
 * A row that an action moves out of its group takes its focused menu with it, so focus goes on to
 * the next row's button, or to the search field.
 */
export function useRowFocus(shown: readonly Shown[], isDialogOpen: boolean) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const search = useRef<HTMLInputElement>(null);
  const [acted, setActed] = useState<Acted | null>(null);
  useEffect(() => {
    if (!acted || isDialogOpen) return;
    // A frame later, after a closing dialog has handed focus back.
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      // A move made on purpose stays.
      if (active && active !== document.body && active !== buttons.current.get(acted.key)) {
        setActed(null);
        return;
      }
      // The row has not moved, or the new rows are not drawn yet.
      if (shown.some((row) => row.key === acted.key && row.group === acted.group)) return;
      setActed(null);
      const keys = shown.map((row) => row.key);
      const next = focusAfter(acted.before, keys, acted.key);
      (next ? buttons.current.get(next) : search.current)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  });
  return {
    search,
    /** The ref of a row's button. */
    bind: (key: string) => (el: HTMLButtonElement | null) => {
      if (el) buttons.current.set(key, el);
      else buttons.current.delete(key);
    },
    /** Notes where the row stands before an action; the answer is called once that is stored. */
    mark: (key: string) => {
      const row = shown.find((r) => r.key === key);
      const before = shown.map((r) => r.key);
      return () => setActed(row ? { key, group: row.group, before } : null);
    },
  };
}
