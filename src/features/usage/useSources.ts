import { useMemo } from "react";
import { useApiKeyUsage, useCredentials } from "../../app/serverQueries.ts";
import { t } from "../../lib/i18n.ts";
import { sources } from "./summary.ts";

/**
 * The sources once both reads have answered, so one still loading never reads as no traffic, and
 * the reads that failed. `isPartial`: a read has given no answer, so no rows is not "no sources".
 * `isShown`: they are on screen, so they are kept up to date.
 */
export function useSources(isShown: boolean) {
  const accounts = useCredentials({ poll: isShown });
  const keys = useApiKeyUsage({ poll: isShown });
  const isLoading = !accounts.isFetched || !keys.isFetched;
  const files = accounts.data?.credentials;
  const usage = keys.data;
  const filesAt = accounts.dataUpdatedAt;
  const usageAt = keys.dataUpdatedAt;
  const rows = useMemo(
    () =>
      isLoading
        ? undefined
        : sources(files ?? null, usage ?? null, { files: filesAt, usage: usageAt }),
    [isLoading, files, usage, filesAt, usageAt],
  );
  const reads = [
    { query: accounts, what: t("usage.sources.accountsRead") },
    { query: keys, what: t("usage.sources.keysRead") },
  ].flatMap(({ query, what }) =>
    query.isError ? [{ what, error: query.error, retry: () => void query.refetch() }] : [],
  );
  return { rows, reads, isPartial: !files || !usage };
}
