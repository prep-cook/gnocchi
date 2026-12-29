// The providers behind the chart: a row's name shows that source alone in it, and again all.
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import {
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
  type TableColumn,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { DataTable } from "../../components/DataTable.tsx";
import { icons } from "../../components/icons.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { currentLocale, t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { sourceName } from "./sourceName.ts";
import type { Source } from "./summary.ts";

/** A null count or rate is unknown: there is no history, or no request to take a share of. */
type Line = {
  id: string;
  name: string;
  provider: string;
  requests: number | null;
  failed: number | null;
  rate: number | null;
  isFailing: boolean;
};

const lineOf = (s: Source): Line => ({
  id: s.key,
  name: sourceName(s),
  provider: s.provider,
  requests: s.total,
  failed: s.failed,
  rate: s.total && s.failed !== null ? s.failed / s.total : null,
  isFailing: s.isFailing,
});

const count = (n: number | null) => (
  <Text hasTabularNumbers>{n === null ? "—" : n.toLocaleString(currentLocale())}</Text>
);

/** An unknown value counts below every known one, so it ends up last when sorting downward. */
const byValue = (field: "requests" | "failed" | "rate") => (a: Line, b: Line) =>
  (a[field] ?? -1) - (b[field] ?? -1);

/** At half or more the provider itself is failing, so the rate carries the attention mark. */
function Rate({ line }: { line: Line }) {
  return (
    <HStack gap={2} vAlign="center" hAlign="end" wrap="nowrap">
      {line.isFailing && (
        <Icon icon={icons.attention} size="sm" color="error" label={t("usage.sources.failing")} />
      )}
      <Text hasTabularNumbers>
        {line.rate === null ? "—" : t("usage.sources.percent", { n: line.rate })}
      </Text>
    </HStack>
  );
}

function columnsOf(
  chosen: string,
  all: number,
  isNarrow: boolean,
  hasShare: boolean,
): TableColumn<Line>[] {
  const name: TableColumn<Line> = {
    key: "name",
    header: t("usage.sources.source"),
    width: proportional(2, { minWidth: layout.columns.source }),
    renderCell: (r) => (
      <HStack gap={2} vAlign="center" wrap="nowrap">
        <Icon icon={providerIcon(r.provider)} size="sm" />
        <Link
          href={r.id === chosen ? "#activity" : `#activity?provider=${encodeURIComponent(r.id)}`}
          aria-current={r.id === chosen ? "true" : undefined}
          color="primary"
          maxLines={1}
        >
          {r.name}
        </Link>
      </HStack>
    ),
  };
  const requests: TableColumn<Line> = {
    key: "requests",
    header: t("usage.sources.requests"),
    width: pixel(isNarrow ? layout.columns.countNarrow : layout.columns.count),
    align: "end",
    sortable: !isNarrow,
    renderCell: (r) => count(r.requests),
  };
  const rate: TableColumn<Line> = {
    key: "rate",
    header: t("usage.sources.failedShare"),
    width: pixel(isNarrow ? layout.columns.rateNarrow : layout.columns.failureRate),
    align: "end",
    sortable: !isNarrow,
    renderCell: (r) => <Rate line={r} />,
  };
  if (isNarrow) return [name, requests, rate];
  const share: TableColumn<Line> = {
    key: "share",
    header: t("usage.sources.share"),
    width: proportional(3, { minWidth: layout.columns.word }),
    renderCell: (r) =>
      r.requests === null ? (
        <Text color="secondary">—</Text>
      ) : (
        <ProgressBar
          label={t("usage.sources.shareOf", { source: r.name })}
          isLabelHidden
          value={r.requests}
          max={all || 1}
          variant="neutral"
        />
      ),
  };
  const failed: TableColumn<Line> = {
    key: "failed",
    header: t("usage.sources.failed"),
    width: pixel(layout.columns.count),
    align: "end",
    sortable: true,
    renderCell: (r) => count(r.failed),
  };
  return hasShare ? [name, requests, share, failed, rate] : [name, requests, failed, rate];
}

/** `rows` undefined: still on their way. */
export function SourceTable({ rows, chosen }: { rows: Source[] | undefined; chosen: string }) {
  const isNarrow = useMediaQuery(layout.phone);
  // Beside the side nav a tablet has room for the figures alone.
  const hasShare = useMediaQuery(layout.panelRoom);
  const lines = (rows ?? []).map(lineOf);
  const all = lines.reduce((n, r) => n + (r.requests ?? 0), 0);
  const { sortedData, sortConfig } = useTableSortableState<Line>({
    data: lines,
    defaultSort: [{ sortKey: "requests", direction: "descending" }],
    comparators: {
      requests: byValue("requests"),
      failed: byValue("failed"),
      rate: byValue("rate"),
    },
  });
  const sortable = useTableSortable<Line>(sortConfig);
  return (
    <DataTable<Line>
      rows={rows && sortedData}
      loadingLabel={t("usage.sources.loading")}
      columns={columnsOf(chosen, all, isNarrow, hasShare)}
      idKey="id"
      plugins={{ sortable }}
    />
  );
}
