// What Overview reads, and what it makes of it.
import { useMemo } from "react";
import { cardsOf } from "../../../features/accounts";
import { isUnused } from "../../../features/overview";
import { accountItems, keyItems } from "../../../lib/attention.ts";
import { t } from "../../../lib/i18n.ts";
import { useAccountRows } from "../../useAccountRows.ts";
import { useKeyEntries } from "../../useKeyEntries.ts";
import { backSoon, providersOf } from "./facts.ts";

type Query = { isError: boolean; error: unknown; refetch: () => unknown };

const failedReads = (reads: [Query, string][]) =>
  reads.flatMap(([query, what]) =>
    query.isError ? [{ what, error: query.error, retry: () => void query.refetch() }] : [],
  );

export function useOverview() {
  // The page's clock is the last answer, so its waits count from what the server said.
  const { credentials, rows, now } = useAccountRows();
  const { config, usage, entries } = useKeyEntries();
  const files = credentials.data?.credentials;
  const report = usage.data;
  const usageAt = usage.dataUpdatedAt;
  const providers = useMemo(
    () =>
      providersOf(cardsOf(rows, entries ?? []), {
        rows,
        usage: report,
        entries: entries ?? [],
        now,
        usageAt,
      }),
    [rows, entries, report, now, usageAt],
  );
  const soon = useMemo(() => backSoon(rows, now), [rows, now]);
  const needs = useMemo(
    () => [...accountItems(files ?? [], now), ...keyItems(entries ?? [])],
    [files, now, entries],
  );
  // `isFetched` stays true while a failed read is tried again, so nothing goes back to grey.
  // A required read that failed ends the wait: the page then shows only its error.
  const isMissing = (credentials.isFetched && !files) || (config.isFetched && !config.data);
  const isLoading = !isMissing && !(credentials.isFetched && config.isFetched && usage.isFetched);
  return {
    isLoading,
    /** Without both lists a count would leave some out, so there is nothing to show. */
    isKnown: !!files && !!entries,
    /** Without it a key group may need handling and not be in the list. */
    hasKeyReport: !!report,
    isUnused: !!files && !!entries && isUnused(files, entries),
    config: config.data,
    now,
    providers,
    needs,
    soon,
    reads: failedReads([
      [credentials, t("overview.read.accounts")],
      [config, t("overview.read.config")],
      [usage, t("overview.read.keyUsage")],
    ]),
  };
}

export type Overview = ReturnType<typeof useOverview>;
