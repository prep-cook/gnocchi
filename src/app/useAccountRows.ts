// Every account as the lists show it: what the server reports, with the quota this tab read.
import { useMemo, useState } from "react";
import { toRows, type Row } from "../lib/accountRows.ts";
import { equal } from "../lib/compare.ts";
import { useQuota } from "./QuotaProvider.tsx";
import { useCredentials } from "./serverQueries.ts";

/** A row that says what it said before keeps its object, so that a table does not draw it again. */
function createKeeper() {
  let last = new Map<string, Row>();
  return (rows: Row[]) => {
    const kept = rows.map((row) => {
      const before = last.get(row.key);
      // The buckets are read from the account alone.
      return before?.account === row.account && equal(before.view, row.view) ? before : row;
    });
    last = new Map(kept.map((row) => [row.key, row]));
    return kept;
  };
}

/** `at` is when the waits count from; without it, the last answer. */
export function useAccountRows(at?: number) {
  const credentials = useCredentials({ poll: true });
  const now = at ?? credentials.dataUpdatedAt;
  const quota = useQuota();
  const [keep] = useState(createKeeper);
  const rows = useMemo(
    () => keep(toRows(credentials.data?.credentials ?? [], quota, now)),
    [credentials.data, quota, now, keep],
  );
  return { credentials, quota, rows, now };
}
