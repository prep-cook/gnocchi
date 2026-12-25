import { useEffect, useRef, useState, type RefObject } from "react";
import { survivorOf, type RuleRow } from "./rules.ts";

/**
 * Remove with a confirmation. Only a removal that the page accepted closes the dialog, and a second
 * press while one is pending does nothing. A removed row takes focus with it, so focus moves to the
 * surviving row, or to the Add button when no rule is left.
 */
export function useRemoveRule({
  rows,
  busy,
  remove,
  addRef,
}: {
  rows: RuleRow[] | undefined;
  busy: boolean;
  remove: (row: RuleRow) => Promise<boolean>;
  addRef: RefObject<HTMLButtonElement | null>;
}) {
  const [target, setTarget] = useState<RuleRow | null>(null);
  const [removed, setRemoved] = useState<RuleRow | null>(null);
  // The dialog is a native modal: it hands focus back to the Remove button that opened it, which
  // is gone by now, so focus is moved only once it has closed.
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focus = rows && removed ? survivorOf(rows, removed) : undefined;

  useEffect(() => {
    if (rows && removed && !focus) addRef.current?.focus();
  }, [rows, removed, focus, addRef]);

  return {
    dialogRef,
    target,
    focus,
    request: (row: RuleRow) => {
      setRemoved(null);
      setTarget(row);
    },
    confirm: async () => {
      if (!target || busy) return;
      const ok = await remove(target);
      const dialog = dialogRef.current;
      setTarget(null);
      if (ok && dialog?.open)
        await new Promise((done) => dialog.addEventListener("close", done, { once: true }));
      if (ok) setRemoved(target);
    },
    close: () => setTarget(null),
  };
}
