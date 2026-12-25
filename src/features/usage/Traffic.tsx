// The Usage tab's traffic: in words how much failed and where, then requests per ten minutes for
// every source or the chosen one, then the sources compared, the failing ones first, each count
// beside the share it makes up.
import { useMemo, useState, type ReactNode } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { proportional, Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { icons } from "../../components/icons.ts";
import { useApiKeyUsage, useCredentials } from "../../app/serverQueries.ts";
import { CardHeading } from "../../components/CardHeading.tsx";
import { TrafficChart } from "../../components/charts/index.ts";
import { loadingCell, placeholderRows, type LoadingRow } from "../../components/loadingRows.tsx";
import { useAvailable } from "../../components/MissingActions.tsx";
import { NotCounted } from "../../components/NotCounted.tsx";
import { ProviderLabel, providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { SectionHeading } from "../../components/SectionHeading.tsx";
import { span } from "../../components/trafficWords.ts";
import { ApiError } from "../../lib/api/client.ts";
import { routes } from "../../lib/api/routes.ts";
import type { Buckets } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { Headline } from "./Headline.tsx";
import { sourceName } from "./sourceName.ts";
import { areKeysCounted, leaders, peaks, sources, trafficOf, type Source } from "./summary.ts";

/** The last answer, also while later reads fail; without one null, undefined until a read ended. */
const answerOf = <T,>(data: T | undefined, isFetched: boolean) =>
  data ?? (isFetched ? null : undefined);

/** Why a read failed; a first read clears its error while it is tried again, so it is kept here. */
function useReason(error: unknown) {
  const [last, setLast] = useState(error);
  if (error && error !== last) setLast(error);
  return error ?? last;
}

/** Both traffic reads and the sources in them, as Overview counts them. */
export function useSources() {
  const credentials = useCredentials({ poll: true });
  const keyUsage = useApiKeyUsage({ poll: true });
  const isAvailable = useAvailable();
  const reason = useReason(keyUsage.error);
  // The last failure says whether the server has the route: one that lacked it may have it by now.
  // Without a failure seen here, what this session knows does.
  const isOffered = reason
    ? !(reason instanceof ApiError && reason.notImplemented)
    : isAvailable(routes.apiKeyUsage);
  const files = answerOf(credentials.data?.credentials, credentials.isFetched);
  const usage = answerOf(keyUsage.data, keyUsage.isFetched);
  const filesAt = credentials.dataUpdatedAt;
  const usageAt = keyUsage.dataUpdatedAt;
  const { rows, isCounted } = useMemo(() => {
    if (files === undefined || usage === undefined) return { rows: undefined, isCounted: false };
    const at = { files: filesAt, usage: usageAt };
    return { rows: sources(files, usage, at), isCounted: areKeysCounted(files, usage, at) };
  }, [files, filesAt, usage, usageAt]);
  const areKeysMissing = usage === null || keyUsage.isError;
  return {
    rows,
    accountRead: credentials.isError
      ? { error: credentials.error, retry: () => void credentials.refetch() }
      : null,
    /** The provider keys' traffic did not load the last time, or this server does not offer it. */
    keyRead: areKeysMissing
      ? {
          isOffered,
          /** An earlier report is still in the numbers. */
          isCounted,
          reason,
          retry: () => void keyUsage.refetch(),
        }
      : null,
    /** The numbers lack something that this server has. */
    isPartial: files === null || credentials.isError || (areKeysMissing && isOffered),
  };
}

function trafficSummary(b: Buckets, times: string[]) {
  const p = peaks(b);
  if (!p.busiest) return t("usage.traffic.none");
  const busy = { total: p.total, time: span(times[p.busiest.at] ?? ""), peak: p.busiest.count };
  return p.worst
    ? t("usage.traffic.summary", {
        ...busy,
        failed: p.failed,
        failTime: span(times[p.worst.at] ?? ""),
        failPeak: p.worst.count,
      })
    : t("usage.traffic.summaryCalm", busy);
}

function sourcesSummary(rows: Source[]) {
  const lead = leaders(rows);
  if (!lead) return t("usage.traffic.none");
  return lead.worst
    ? t("usage.sources.summary", {
        source: sourceName(lead.busiest),
        worst: sourceName(lead.worst),
      })
    : t("usage.sources.summaryCalm", { source: sourceName(lead.busiest) });
}

const NO_BUCKETS: Buckets = { total: [], failed: [] };

function TrafficCard({
  rows,
  times,
  choice,
  onChoose,
}: {
  rows: Source[] | undefined;
  times: string[];
  choice: Source | undefined;
  onChoose: (key: string) => void;
}) {
  const traffic = rows && trafficOf(rows, choice?.key ?? "");
  const categories = useMemo(
    () => times.map((time) => ({ tick: time.split("-")[0] ?? "", full: span(time) })),
    [times],
  );
  const name = choice ? sourceName(choice) : t("usage.traffic.all");
  return (
    <Card padding={roles.card.padding}>
      <VStack gap={roles.gap.card} id="activity-traffic">
        <CardHeading
          icon={icons.traffic}
          title={t("usage.traffic.heading")}
          description={t("usage.page.window")}
          actions={
            <Selector
              label={t("usage.traffic.source")}
              isLabelHidden
              value={choice?.key ?? ""}
              onChange={onChoose}
              options={[
                { value: "", label: t("usage.traffic.all") },
                ...(rows ?? [])
                  .filter((r) => r.buckets)
                  .map((r) => ({
                    value: r.key,
                    label: sourceName(r),
                    icon: providerIcon(r.provider),
                  })),
              ]}
            />
          }
        />
        {traffic === null ? (
          <EmptyState title={t("usage.sources.notReported")} headingLevel={4} isCompact />
        ) : (
          <TrafficChart
            categories={categories}
            buckets={traffic ?? NO_BUCKETS}
            names={{ requests: t("usage.traffic.requests"), failed: t("usage.traffic.failed") }}
            label={t("usage.traffic.label", { source: name })}
            summary={traffic ? trafficSummary(traffic, times) : t("usage.traffic.loading")}
            loading={!traffic}
          />
        )}
      </VStack>
    </Card>
  );
}

const share = (part: number, whole: number) => (whole > 0 ? part / whole : 0);

/** A source's part of all requests: the template's acquisition bar and the share beside it. */
function ShareBar({ source, all }: { source: Source; all: number }) {
  return (
    <HStack gap={3} vAlign="center" wrap="nowrap">
      <StackItem size="fill">
        <ProgressBar
          label={t("usage.sources.shareOf", { source: sourceName(source) })}
          isLabelHidden
          value={source.total}
          max={Math.max(all, 1)}
          variant="neutral"
        />
      </StackItem>
      <Text hasTabularNumbers textWrap="nowrap">
        {t("usage.sources.percent", { n: share(source.total, all) })}
      </Text>
    </HStack>
  );
}

type ChooseSource = (key: string) => void;

function ChartToggle({
  source,
  isChosen,
  onChoose,
}: {
  source: Source;
  isChosen: boolean;
  onChoose: ChooseSource;
}) {
  const name = sourceName(source);
  return (
    <ToggleButton
      label={t("usage.sources.show", { source: name })}
      isIconOnly
      size={roles.rowAction.size}
      isPressed={isChosen}
      icon={<Icon icon={icons.traffic} size="sm" />}
      onPressedChange={(pressed) => onChoose(pressed ? source.key : "")}
    />
  );
}

type Row = LoadingRow<Source>;

const count = (n: number) => <Text hasTabularNumbers>{t("usage.tiles.count", { n })}</Text>;

const name = (s: Source) => (
  <VStack gap={0.5}>
    <ProviderLabel provider={s.provider} color="secondary">
      <Text weight={roles.textWeight.emphasis}>{sourceName(s)}</Text>
    </ProviderLabel>
    {s.isFailing && (
      <HStack gap={1} vAlign="center" wrap="nowrap">
        <Icon icon={icons.warning} color="warning" size="sm" />
        <Text type={roles.textType.supporting} color="secondary">
          {t("usage.sources.failing")}
        </Text>
      </HStack>
    )}
  </VStack>
);

const notReported = (
  <Text type={roles.textType.supporting} color="secondary">
    {t("usage.sources.notReported")}
  </Text>
);

/** On a phone the numbers sit under the name, so the row keeps the screen's width. */
function PhoneSource({ source: s, all }: { source: Source; all: number }) {
  return (
    <VStack gap={2}>
      {name(s)}
      {s.buckets ? (
        <>
          <ShareBar source={s} all={all} />
          <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers>
            {t("usage.sources.line", {
              total: s.total,
              failed: s.failed,
              failedShare: share(s.failed, s.total),
            })}
          </Text>
        </>
      ) : (
        notReported
      )}
    </VStack>
  );
}

const known = (render: (s: Source) => ReactNode) =>
  loadingCell((s: Source) => (s.buckets ? render(s) : null));

/** Requests, its share of all requests, failed, and its share of the source's requests. */
const numberColumns = (all: number): TableColumn<Row>[] => [
  {
    key: "requests",
    header: t("usage.sources.requests"),
    align: "end",
    renderCell: known((s) => count(s.total)),
  },
  {
    key: "share",
    header: t("usage.sources.share"),
    width: proportional(2, { minWidth: layout.tableColumnFloor }),
    renderCell: known((s) => <ShareBar source={s} all={all} />),
  },
  {
    key: "failed",
    header: t("usage.sources.failed"),
    align: "end",
    renderCell: known((s) => count(s.failed)),
  },
  {
    key: "failedShare",
    header: t("usage.sources.failedShare"),
    align: "end",
    renderCell: known((s) => (
      <Text hasTabularNumbers>{t("usage.sources.percent", { n: share(s.failed, s.total) })}</Text>
    )),
  },
];

/** Wide: the source, its numbers, the chart toggle; on a phone, the source with its numbers. */
function sourceColumns(
  all: number,
  chosen: string,
  onChoose: ChooseSource,
  isPhone: boolean,
): TableColumn<Row>[] {
  const source: TableColumn<Row> = {
    key: "source",
    header: t("usage.sources.source"),
    width: proportional(isPhone ? 4 : 2, { minWidth: layout.tableColumnFloor }),
    renderCell: loadingCell((s) =>
      isPhone ? (
        <PhoneSource source={s} all={all} />
      ) : (
        <VStack gap={0}>
          {name(s)}
          {!s.buckets && notReported}
        </VStack>
      ),
    ),
  };
  const toggle: TableColumn<Row> = {
    key: "chart",
    header: t("usage.sources.chart"),
    align: "end",
    renderCell: known((s) => (
      <ChartToggle source={s} isChosen={s.key === chosen} onChoose={onChoose} />
    )),
  };
  return isPhone ? [source, toggle] : [source, ...numberColumns(all), toggle];
}

function SourceTable({
  rows,
  chosen,
  onChoose,
}: {
  rows: Source[] | undefined;
  chosen: string;
  onChoose: (key: string) => void;
}) {
  const isPhone = useAppShellMobile().isMobile;
  const all = rows?.reduce((n, r) => n + r.total, 0) ?? 0;
  const data: Row[] = rows ? rows.map((s) => ({ id: s.key, item: s })) : placeholderRows;
  // A fragment: the Table bleeds into its container's top padding when it is its parent's first
  // child, which pulled it up against the chart card.
  return (
    <>
      <Table<Row>
        data={data}
        columns={sourceColumns(all, chosen, onChoose, isPhone)}
        idKey="id"
        density={roles.table.density}
        dividers="rows"
      />
      {rows && (
        <Text type={roles.textType.supporting} color="secondary">
          {sourcesSummary(rows)}
        </Text>
      )}
    </>
  );
}

type Traffic = ReturnType<typeof useSources>;

/** What the numbers lack and why, with the way to read it again unless this server has none. */
function KeysNotice({ read }: { read: NonNullable<Traffic["keyRead"]> }) {
  const { isCounted, reason, retry } = read;
  if (!read.isOffered)
    return (
      <HStack gap={2} vAlign="center">
        <Icon icon="info" size="sm" color="info" />
        <Text type={roles.textType.supporting} color="secondary">
          {t("usage.sources.keysNotReported")}
        </Text>
      </HStack>
    );
  // The page was opened while the failed read was under way again: no reason yet.
  if (!reason) return <NotCounted text={t("overview.chart.keysMissing")} retry={retry} />;
  const why = { reason: errorText(reason) };
  return (
    <NotCounted
      text={isCounted ? t("usage.sources.keysStale", why) : t("usage.sources.keysMissing", why)}
      retry={retry}
    />
  );
}

const NO_TIMES: string[] = [];

type SourcesProps = {
  rows: Source[] | undefined;
  chosen: string;
  onChoose: ChooseSource;
};

/** The chart of every source or the chosen one, then the sources compared. */
function Sources({ rows, chosen, onChoose }: SourcesProps) {
  const times = rows?.find((r) => r.buckets)?.buckets?.times ?? NO_TIMES;
  const choice = rows?.find((r) => r.key === chosen && r.buckets);
  return (
    <>
      <TrafficCard rows={rows} times={times} choice={choice} onChoose={onChoose} />
      <VStack gap={roles.gap.card}>
        <SectionHeading icon={icons.sources} title={t("usage.sources.heading")} />
        <SourceTable rows={rows} chosen={choice?.key ?? ""} onChoose={onChoose} />
      </VStack>
    </>
  );
}

/**
 * The traffic section. `rows` is undefined while either read is pending, so a source still
 * loading never reads as no traffic; a read that already failed is named meanwhile.
 */
export function TrafficSection({
  traffic,
  chosen,
  onChoose,
}: {
  traffic: Traffic;
  chosen: string;
  onChoose: ChooseSource;
}) {
  const { rows, accountRead, keyRead, isPartial } = traffic;
  const isEmpty = rows?.length === 0;
  return (
    <VStack gap={roles.gap.section}>
      {accountRead && (
        <ReadError
          error={accountRead.error}
          what={t("usage.sources.accountsRead")}
          retry={accountRead.retry}
        />
      )}
      {(!isEmpty || keyRead) && (
        <VStack gap={2}>
          <Headline rows={rows} isPartial={isPartial} />
          {keyRead && <KeysNotice read={keyRead} />}
        </VStack>
      )}
      {!isEmpty && <Sources rows={rows} chosen={chosen} onChoose={onChoose} />}
      {/* With no rows, a failed read says why; nothing read at all is the empty state. */}
      {isEmpty && !isPartial && (
        <EmptyState
          icon={<Icon icon={icons.sources} size="lg" />}
          title={t("usage.sources.empty")}
          headingLevel={roles.heading.section}
          isCompact
        />
      )}
    </VStack>
  );
}
