// Every account as the lists show it: what the server reports, with the quota this tab read.
import { useMemo } from "react";
import { toRows } from "../lib/accountRows.ts";
import { useQuota } from "./QuotaProvider.tsx";
import { useCredentials } from "./serverQueries.ts";

/** `at` is when the waits count from; without it, the last answer. */
export function useAccountRows(at?: number) {
  const credentials = useCredentials({ poll: true });
  const now = at ?? credentials.dataUpdatedAt;
  const quota = useQuota();
  const rows = useMemo(
    () =>
      toRows(
        credentials.data?.credentials ?? [],
        {
          limits: quota.limits,
          hasSource: quota.hasSource,
        },
        now,
      ),
    [credentials.data, quota, now],
  );
  return { credentials, quota, rows, now };
}
