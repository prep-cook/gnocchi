// Overview as a work list, from the Astryx template incident-console on the shared PageFrame: the
// accounts by name, grouped by what they ask of the operator, and a side column with the providers
// and the traffic. Deviations from the template, one per line with its reason:
// - No inspector: a row opens the account on Accounts, which has it. Its place holds the two facts
//   that say whether the proxy serves at all.
// - No filter bar or status control: the page shows only what needs a look, never the whole list.
// - The side column is a column of cards in the page's scroll, not a panel, and folds under the
//   groups where dashboard-alert-rail folds its rail.
// - No time-window control: the server keeps 200 minutes for one proxy.
// - No header line: "Updated <time>" would arrive with the data and push the header on a phone,
//   and the sidebar footer already shows the server and whether it answers.
// - First run: the step card shows from the moment the server has no account and no provider key
//   until the steps are done or dismissed; while it has none it replaces the rest.
import { useMemo } from "react";
import { Button } from "@astryxdesign/core/Button";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useApiKeyUsage, useConfig, useCredentials } from "../../app/serverQueries.ts";
import { useAccountRows } from "../../app/useAccountRows.ts";
import { icons } from "../../components/icons.ts";
import { ReadError } from "../../components/ReadError.tsx";
import { useHeldPlaces } from "../../components/useHeldPlaces.ts";
import type { Config } from "../../lib/api/config.ts";
import type { Credential } from "../../lib/api/credentials.ts";
import type { ApiKeyUsage } from "../../lib/api/observability.ts";
import { readPath } from "../../lib/configPath.ts";
import { t } from "../../lib/i18n.ts";
import { axisOf, isCounted, keysOf, reportOf, totalTraffic } from "../../lib/traffic.ts";
import { byStep, stepCounts } from "../../lib/triage.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { FirstRun, useFirstRun } from "./FirstRun.tsx";
import { ProvidersCard, TrafficCard } from "./Side.tsx";
import { keyFamiliesOf, keyTotals, noticesOf, providersOf, servingOf } from "./summary.ts";
import { LoadingVerdict, Notices, Verdict } from "./Verdict.tsx";
import { LoadingWork, Work } from "./Work.tsx";

type Read = { error: unknown; what: string; retry: () => void };

const failedRead = (
  query: { isError: boolean; error: unknown; refetch: () => unknown },
  what: string,
): Read | null =>
  query.isError ? { error: query.error, what, retry: () => void query.refetch() } : null;

const present = (reads: (Read | null)[]) => reads.filter((r): r is Read => r !== null);

/**
 * The provider keys by family, once the config that stores them is read, and their usage. The last
 * report stands while a poll fails; `usage` is null when none has come, undefined before the first.
 */
function useKeys(config: Config | undefined) {
  const read = useApiKeyUsage({ poll: true });
  const usage = read.data ?? (read.isFetched ? null : undefined);
  const families = useMemo(() => config && keyFamiliesOf(config, usage ?? null), [config, usage]);
  return { read, usage, families, totals: keyTotals(families ?? []) };
}

const NO_FILES: Credential[] = [];
const NO_TIMES: string[] = [];

/** The traffic of the accounts and the keys once both reads have ended; without an answer, none. */
function useTraffic(
  files: Credential[] | undefined,
  filesAt: number,
  usage: ApiKeyUsage | null | undefined,
  usageAt: number,
) {
  const { traffic, areKeysCounted } = useMemo(() => {
    if (!files || usage === undefined) return { traffic: undefined, areKeysCounted: false };
    const keys = reportOf(usageAt, keysOf(usage));
    const reports = [reportOf(filesAt, files), keys];
    const axis = axisOf(reports);
    return { traffic: totalTraffic(reports, axis), areKeysCounted: isCounted(keys, axis) };
  }, [files, filesAt, usage, usageAt]);
  return { traffic, times: traffic?.times ?? NO_TIMES, areKeysCounted };
}

/** The keys' traffic when it did not load the last time, and whether an earlier report counts. */
function missingKeys({ read, usage }: ReturnType<typeof useKeys>, areCounted: boolean) {
  // A first read that failed is no error while it is tried again, but still missing.
  if (!read.isError && usage !== null) return null;
  return { isCounted: areCounted, retry: () => void read.refetch() };
}

/** How many client keys the config holds; undefined until it is read. */
function clientKeysOf(config: Config | undefined) {
  if (!config) return undefined;
  const clients = readPath(config, "access/api-keys", []);
  return Array.isArray(clients) ? clients.length : 0;
}

/**
 * Every read the page shows and what the regions derive from them. A failed poll keeps the last
 * answer on screen; the failure is shown above it.
 */
function useOverviewData() {
  // The page's clock is the last answer, so its waits count from what the server said.
  const now = useCredentials({ poll: true }).dataUpdatedAt;
  const { credentials, rows } = useAccountRows(now);
  const config = useConfig();
  const files = credentials.data?.credentials;
  const keys = useKeys(config.data);
  // The accounts did not load; `isFetched` stays true while the read is tried again.
  const isUnread = !files && credentials.isFetched;
  const clientKeys = clientKeysOf(config.data);
  const { areKeysCounted, ...traffic } = useTraffic(
    isUnread ? NO_FILES : files,
    now,
    keys.usage,
    keys.read.dataUpdatedAt,
  );
  // What the counts wait for, so they do not jump; a failed read leaves its part out.
  const isPending =
    !(files || isUnread) ||
    !(keys.families || config.isError) ||
    (keys.totals.total > 0 && keys.usage === undefined);
  return {
    ...{ now, rows, clientKeys, isUnread, isLoading: isPending },
    ...traffic,
    families: keys.families ?? [],
    keys: keys.totals,
    notices: noticesOf(clientKeys, keys.totals.failing),
    serving: servingOf(files, keys.families && keys.totals.total, keys.usage),
    reads: present([
      failedRead(credentials, t("overview.read.accounts")),
      failedRead(config, t("overview.read.config")),
      // Without any report only the traffic card says so, beside the numbers that lack it.
      keys.read.data ? failedRead(keys.read, t("overview.read.keyUsage")) : null,
    ]),
    keyRead: missingKeys(keys, areKeysCounted),
  };
}

type Data = ReturnType<typeof useOverviewData>;

/** The answer, the warnings and the groups. */
function WorkColumn({ data, connect }: { data: Data; connect: () => void }) {
  const { rows, now, keys } = data;
  const { places, held, listProps } = useHeldPlaces(rows);
  const groups = byStep(rows, places);
  // What the page says is the state now; only a held row's place is an earlier one.
  const counts = stepCounts(rows);
  if (data.isLoading)
    return (
      <VStack gap={roles.gap.section}>
        <LoadingVerdict />
        <LoadingWork />
      </VStack>
    );
  return (
    <VStack gap={roles.gap.section} {...listProps}>
      {/* Accounts that did not load are not "no account": the keys answer, or nothing does. */}
      {(!data.isUnread || keys.total > 0) && (
        <Verdict
          accounts={{ total: rows.length, ready: rows.filter((r) => r.view.ready).length }}
          keys={keys}
          counts={counts}
        />
      )}
      <Notices notices={data.notices} />
      {rows.length > 0 && <Work {...{ groups, counts, held, now, connect }} />}
    </VStack>
  );
}

function Body({ data, connect }: { data: Data; connect: () => void }) {
  const isNarrow = useMediaQuery(layout.railFolds);
  const providers = providersOf(data.rows);
  const work = <WorkColumn data={data} connect={connect} />;
  const side = (
    <VStack gap={roles.gap.card}>
      {(data.isLoading || providers.length + data.families.length > 0) && (
        <ProvidersCard providers={providers} keys={data.families} isLoading={data.isLoading} />
      )}
      <TrafficCard
        traffic={data.traffic}
        times={data.times}
        isUnread={data.isUnread}
        keyRead={data.keyRead}
      />
    </VStack>
  );
  if (isNarrow)
    return (
      <>
        {work}
        {side}
      </>
    );
  return (
    <HStack gap={roles.gap.section} vAlign="start" wrap="nowrap">
      <StackItem size="fill">{work}</StackItem>
      <VStack width={layout.sideColumn}>{side}</VStack>
    </HStack>
  );
}

export default function Overview() {
  const data = useOverviewData();
  const connect = useConnectAccount();
  const firstRun = useFirstRun(data.serving, data.clientKeys);
  // The steps are the whole page once the server has said that it has nothing to serve with.
  const isFirstRun = firstRun.isShown && data.serving?.count === 0;
  return (
    <PageFrame
      title={t("overview.page.title")}
      width="full"
      actions={
        <Button
          label={t("overview.page.connect")}
          variant={roles.primaryAction.variant}
          size={roles.primaryAction.size}
          icon={<Icon icon={icons.add} />}
          onClick={connect}
        />
      }
    >
      {firstRun.isShown && (
        <FirstRun
          done={firstRun.done}
          // With the rest of the page shown, the errors stand above it.
          reads={isFirstRun ? data.reads : []}
          connect={connect}
          onDismiss={firstRun.dismiss}
        />
      )}
      {!isFirstRun && (
        <>
          {data.reads.map((read) => (
            <ReadError key={read.what} {...read} />
          ))}
          <Body data={data} connect={connect} />
        </>
      )}
    </PageFrame>
  );
}
