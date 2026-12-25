import { useCallback, useState } from "react";

/** Which groups of a list are folded; all are open at first. */
export function useFolded<S extends string>() {
  const [folded, setFolded] = useState<ReadonlySet<S>>(() => new Set());
  const onFold = useCallback(
    (step: S) =>
      setFolded((now) => {
        const next = new Set(now);
        if (!next.delete(step)) next.add(step);
        return next;
      }),
    [],
  );
  return { folded, onFold };
}
