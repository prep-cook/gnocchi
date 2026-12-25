import { useEffect, useState } from "react";

/** Longer than a dialog or a toast takes to leave. */
export const LEAVE_MS = 1000;

/**
 * Whether a dialog belongs in the page: while it is open, and until it has left. Password managers
 * count every closed dialog and menu in the page, and turn their own menu off after a few.
 */
export function useIsPresent(isOpen: boolean) {
  const [isPresent, setPresent] = useState(isOpen);
  if (isOpen && !isPresent) setPresent(true);
  useEffect(() => {
    if (isOpen) return;
    const left = setTimeout(() => setPresent(false), LEAVE_MS);
    return () => clearTimeout(left);
  }, [isOpen]);
  return isPresent;
}
