// Overview: whether all is well. Four figures, each a link to its page, and the traffic; until
// there is something to serve with, the steps to a first request instead.
import { useMemo } from "react";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useCredentials } from "../../app/serverQueries.ts";
import { useAccountRows } from "../../app/useAccountRows.ts";
import { useKeyEntries } from "../../app/useKeyEntries.ts";
import { bucketsOf, Traffic } from "../../components/charts/index.ts";
import { ReadError } from "../../components/ReadError.tsx";
import { readPath } from "../../lib/configPath.ts";
import { t } from "../../lib/i18n.ts";
import { keysOf, reportOf, totalTraffic } from "../../lib/traffic.ts";
import { Figures } from "./Figures.tsx";
import { figuresOf } from "./figures.ts";
import { FirstUse } from "./FirstUse.tsx";
import { isUnused } from "./summary.ts";

type Query = { isError: boolean; error: unknown; refetch: () => unknown };

const failedReads = (reads: [Query, string][]) =>
  reads.flatMap(([query, what]) =>
    query.isError ? [{ what, error: query.error, retry: () => void query.refetch() }] : [],
  );

function useOverviewData() {
  // The page's clock is the last answer, so its waits count from what the server said.
  const now = useCredentials({ poll: true }).dataUpdatedAt;
  const { credentials, rows } = useAccountRows(now);
  const { config, usage, entries } = useKeyEntries();
  const files = credentials.data?.credentials;
  const report = usage.data;
  const usageAt = usage.dataUpdatedAt;
  const traffic = useMemo(
    () =>
      files || report
        ? totalTraffic([reportOf(now, files ?? []), reportOf(usageAt, keysOf(report ?? null))])
        : undefined,
    [files, report, now, usageAt],
  );
  // `isFetched` stays true while a failed read is tried again, so nothing goes back to grey.
  const isLoading = !(credentials.isFetched && config.isFetched && usage.isFetched);
  const clientKeys = config.data && readPath(config.data, "access/api-keys", []);
  return {
    isLoading,
    isUnused: !!files && !!entries && isUnused(files, entries),
    hasClientKey: Array.isArray(clientKeys) && clientKeys.length > 0,
    figures: figuresOf(files ? rows : null, entries, traffic),
    buckets: isLoading ? null : bucketsOf(traffic ?? null),
    reads: failedReads([
      [credentials, t("overview.read.accounts")],
      [config, t("overview.read.config")],
      [usage, t("overview.read.keyUsage")],
    ]),
  };
}

export default function Overview() {
  const data = useOverviewData();
  return (
    <PageFrame title={t("overview.page.title")}>
      {data.reads.map((read) => (
        <ReadError key={read.what} {...read} />
      ))}
      {data.isUnused ? (
        <FirstUse hasClientKey={data.hasClientKey} />
      ) : (
        <>
          <Figures figures={data.figures} isLoading={data.isLoading} />
          <Traffic rows={data.buckets} />
        </>
      )}
    </PageFrame>
  );
}
