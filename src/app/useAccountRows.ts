// Every account as the lists show it: what the server reports, with the quota this tab read.
import { useMemo } from "react";
import { toRows } from "../lib/accountRows.ts";
import { useQuota } from "./QuotaProvider.tsx";
import { useCredentials } from "./serverQueries.ts";

export function useAccountRows(now: number) {
  const credentials = useCredentials({ poll: true });
  const quota = useQuota();
  const rows = useMemo(
    () =>
      toRows(
        credentials.data?.credentials ?? [],
        {
          limits: quota.limits,
          isLive: (a) => {
            const r = quota.reading(a);
            return !!r && "windows" in r;
          },
          hasSource: quota.hasSource,
        },
        now,
      ),
    [credentials.data, quota, now],
  );
  return { credentials, quota, rows };
}
