// Who used it: a row per provider, client key or model, the most expensive first.
import * as stylex from "@stylexjs/stylex";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon, type IconType } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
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
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { useWidth } from "../../components/useWidth.ts";
import type { ClientKey } from "../../lib/api/clientKeys.ts";
import type { UsageCosts } from "../../lib/api/observability.ts";
import { compact } from "../../lib/compact.ts";
import { currentLocale, t } from "../../lib/i18n.ts";
import { makerOf } from "../../lib/modelMaker.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import {
  costWords,
  groupWords,
  isPartlyPriced,
  isUnpriced,
  nameOf,
  tokensOf,
  type Group,
} from "./cost.ts";

const styles = stylex.create({
  // The name is what gives way.
  fixed: { flexShrink: 0 },
});

type Line = {
  id: string;
  name: string;
  /** The mark before the name; a client key has none. */
  mark: IconType | undefined;
  requests: number;
  input: number;
  output: number;
  tokens: number;
  /** Null where no token has a known price. For the bar and the order; `words` is what is shown. */
  cost: number | null;
  words: string;
  isPartial: boolean;
};

function markOf(group: Group, value: string) {
  if (group === "client_key") return undefined;
  return providerIcon(group === "model" ? makerOf(value) : value);
}

const linesOf = (
  { rows }: UsageCosts,
  group: Group,
  keys: readonly ClientKey[] | undefined,
): Line[] =>
  rows.map((row) => ({
    id: row.value,
    name: nameOf(group, row.value, keys),
    mark: markOf(group, row.value),
    requests: row.requests,
    input: row.input_tokens,
    output: row.output_tokens,
    tokens: tokensOf(row),
    cost: isUnpriced(row) ? null : Number(row.cost_usd),
    words: costWords(row),
    isPartial: isPartlyPriced(row),
  }));

/** A row without a price counts below every amount, so it ends up last when sorting downward. */
const byValue = (field: "requests" | "input" | "output" | "cost") => (a: Line, b: Line) =>
  (a[field] ?? -1) - (b[field] ?? -1);
const comparators = {
  requests: byValue("requests"),
  input: byValue("input"),
  output: byValue("output"),
  cost: byValue("cost"),
};

const Quiet = ({ children }: { children: string }) => (
  <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers maxLines={1}>
    {children}
  </Text>
);

const Name = ({ line, group }: { line: Line; group: Group }) => (
  <Text type={group === "model" ? roles.textType.identifier : roles.textType.body} maxLines={1}>
    {line.name}
  </Text>
);

const Amount = ({ line }: { line: Line }) => (
  <Text hasTabularNumbers color={line.cost === null ? "secondary" : undefined}>
    {line.words}
  </Text>
);

/** A phone's rows: the name over what was used, and the amount over what it leaves out. */
const narrowColumns = (group: Group): TableColumn<Line>[] => [
  {
    key: "name",
    header: groupWords[group](),
    width: proportional(1),
    renderCell: (r) => (
      <VStack gap={1}>
        <HStack gap={2} vAlign="center" wrap="nowrap">
          {r.mark && <Icon icon={r.mark} size="sm" />}
          <Name line={r} group={group} />
        </HStack>
        <Quiet>{t("usage.cost.line", { requests: r.requests, tokens: compact(r.tokens) })}</Quiet>
      </VStack>
    ),
  },
  {
    key: "cost",
    header: t("usage.cost.title"),
    width: pixel(layout.columns.costNarrow),
    align: "end",
    renderCell: (r) => (
      <VStack gap={1} hAlign="end">
        <Amount line={r} />
        {/* Every row has this second line, so all rows have one height. */}
        <Quiet>{r.isPartial ? t("usage.cost.partly") : "\u00a0"}</Quiet>
      </VStack>
    ),
  },
];

const figure = (
  key: "requests" | "input" | "output",
  header: string,
  words: (n: number) => string,
): TableColumn<Line> => ({
  key,
  header,
  width: pixel(layout.columns.count),
  align: "end",
  sortable: true,
  renderCell: (r) => <Text hasTabularNumbers>{words(r[key])}</Text>,
});

/** The name takes the room up to `costBarFrom`, then the bar, then both share it. */
const widthsAt = (width: number) => ({
  name:
    width >= layout.costBarFrom && width < layout.costSharedFrom
      ? pixel(layout.columns.costName)
      : proportional(2, { minWidth: layout.columns.source }),
  bar: width < layout.costBarFrom ? pixel(layout.columns.bar) : proportional(3),
});

const wideColumns = (
  group: Group,
  all: number,
  widths: ReturnType<typeof widthsAt>,
): TableColumn<Line>[] => [
  {
    key: "name",
    header: groupWords[group](),
    width: widths.name,
    renderCell: (r) => (
      <HStack gap={2} vAlign="center" wrap="nowrap">
        {r.mark && <Icon icon={r.mark} size="sm" />}
        <Name line={r} group={group} />
        {r.isPartial && (
          <HStack xstyle={styles.fixed}>
            <Quiet>{t("usage.cost.partly")}</Quiet>
          </HStack>
        )}
      </HStack>
    ),
  },
  figure("requests", t("usage.traffic.requests"), (n) => n.toLocaleString(currentLocale())),
  figure("input", t("usage.cost.input"), compact),
  figure("output", t("usage.cost.output"), compact),
  {
    key: "cost",
    header: t("usage.cost.title"),
    width: pixel(layout.columns.rate),
    align: "end",
    sortable: true,
    renderCell: (r) => <Amount line={r} />,
  },
  {
    key: "share",
    header: t("usage.sources.share"),
    width: widths.bar,
    renderCell: (r) =>
      r.cost === null ? (
        <Text color="secondary">—</Text>
      ) : (
        <ProgressBar
          label={t("usage.cost.shareOf", { name: r.name })}
          isLabelHidden
          value={r.cost}
          max={all || 1}
          variant="neutral"
        />
      ),
  },
];

/** `costs` undefined: still on their way. `keys` undefined: they could not be read. */
export function CostTable({
  costs,
  group,
  keys,
}: {
  costs: UsageCosts | undefined;
  group: Group;
  keys: readonly ClientKey[] | undefined;
}) {
  const [ref, width] = useWidth();
  const isPhone = useMediaQuery(layout.phone);
  const isNarrow = isPhone || (width > 0 && width < layout.costNarrowBelow);
  const { sortedData, sortConfig } = useTableSortableState<Line>({
    data: costs ? linesOf(costs, group, keys) : [],
    defaultSort: [{ sortKey: "cost", direction: "descending" }],
    comparators,
  });
  const sortable = useTableSortable<Line>(sortConfig);
  const columns = isNarrow
    ? narrowColumns(group)
    : wideColumns(group, Number(costs?.cost_usd ?? 0), widthsAt(width));
  return (
    <VStack ref={ref}>
      <DataTable<Line>
        rows={costs && sortedData}
        loadingLabel={t("app.read.loading", { what: t("usage.cost.what") })}
        columns={columns}
        idKey="id"
        isTwoLines={isNarrow}
        plugins={{ sortable }}
      />
    </VStack>
  );
}
