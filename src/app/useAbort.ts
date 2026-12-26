import { useCallback, useEffect, useRef } from "react";

/**
 * A signal for work that must not outlive its successor or its component: `start` aborts the last
 * one and hands out the next, and unmounting aborts too.
 */
export function useAbort() {
  const current = useRef<AbortController | null>(null);
  const abort = useCallback(() => current.current?.abort(), []);
  const start = useCallback(() => {
    abort();
    current.current = new AbortController();
    return current.current.signal;
  }, [abort]);
  useEffect(() => abort, [abort]);
  return { start, abort };
}
