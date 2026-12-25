// The Models view's table: one row per model of the chosen families, 20 to a page, under the header
// of its group (lib/triage.ts): what nothing can serve now comes first, with the reason and one
// action that leads to where it is put right; models of a provider that was never connected come
// last. A column sorts inside each group. A narrow list beside the open panel drops the columns the
// panel shows; without a panel it keeps them all and scrolls in its own box. A phone's rows stack.
import { useMemo, type ReactNode } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Pagination } from "@astryxdesign/core/Pagination";
import {
  pixel,
  proportional,
  Table,
  useTableSortable,
  useTableSortableState,
  type TableColumn,
  type TablePlugin,
  type TableSortComparator,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Ellipsis } from "lucide-react";
import { GroupHeader } from "../../components/GroupHeader.tsx";
import { icons } from "../../components/icons.ts";
import { useListShape, type ListShape } from "../../components/listShape.ts";
import { StatusLamp } from "../../components/StatusLamp.tsx";
import { stepName } from "../../components/steps.ts";
import { ProviderLabel } from "../../components/ProviderIcon.tsx";
import { useFolded } from "../../components/useFolded.ts";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { stepLook, type ModelStep } from "../../lib/triage.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import {
  kilo,
  modelStepOf,
  PAGE_SIZE,
  pageItems,
  type Down,
  type Item,
  type ModelRow,
} from "./modelConfig.ts";
import { useRowActivation } from "./rowActivation.ts";
import { SkeletonTable } from "./SkeletonTable.tsx";

export const share = (n: number) => proportional(n, { minWidth: layout.tableColumnFloor });
/**
 * A provider column at the fixed width of its mark and longest name. Not a share with that floor:
 * the Table sizes every share by the largest floor per share, which would widen every column.
 */
export const providerShare = pixel(layout.providerColumn);

export type ModelActions = {
  onAlias: (row: ModelRow) => void;
  onExclude: (row: ModelRow) => void;
  onAllow: (row: ModelRow) => void;
};

/** The model ID in the identifier type with its copy button. */
export function ModelId({ id }: { id: string }) {
  const { copy, isCopied } = useClipboard({ announce: t("models.row.copied") });
  return (
    <HStack gap={1} vAlign="center">
      <Text type={roles.textType.identifier}>{id}</Text>
      <IconButton
        label={t("models.row.copy", { model: id })}
        tooltip={t("models.row.copyShort")}
        variant={roles.rowAction.variant}
        size={roles.rowAction.size}
        icon={<Icon icon={isCopied ? "check" : "copy"} size="sm" />}
        onClick={() => void copy(id)}
      />
    </HStack>
  );
}

const reasons: Partial<Record<Down["why"], () => string>> = {
  act: () => t("models.down.act"),
  wait: () => t("models.down.wait"),
  off: () => t("models.down.off"),
};

/** The reason of a model that nothing can serve, whose group says that much; else its group. */
export function statusOf(row: ModelRow) {
  const step = modelStepOf(row);
  return (step === "down" && row.down && reasons[row.down.why]?.()) || stepName(step);
}

const steps: Record<Down["to"], () => string> = {
  why: () => t("triage.row.why"),
  connect: () => t("models.row.connect"),
  addKey: () => t("keys.page.add"),
};

/** The one step for a model that nothing can serve; one excluded everywhere has none. */
function NextStep({ row }: { row: ModelRow }) {
  if (!row.down || modelStepOf(row) === "excluded") return null;
  return <Button label={steps[row.down.to]()} size="sm" href={row.down.href} />;
}

function RowMenu({ row, actions }: { row: ModelRow; actions: ModelActions }) {
  return (
    <DropdownMenu
      menuMaxHeight={layout.menuMaxHeight}
      button={{
        label: t("models.row.menu", { model: row.id }),
        variant: roles.rowAction.variant,
        size: roles.rowAction.size,
        icon: <Icon icon={Ellipsis} size="sm" />,
        isIconOnly: true,
      }}
      hasChevron={false}
      alignment="end"
      items={[
        { label: t("models.row.addAlias"), onClick: () => actions.onAlias(row) },
        ...(!row.excludedBy || row.isPartial
          ? [{ label: t("models.row.exclude"), onClick: () => actions.onExclude(row) }]
          : []),
        ...(row.excludedBy
          ? [{ label: t("models.row.allow"), onClick: () => actions.onAllow(row) }]
          : []),
      ]}
    />
  );
}

/** A token limit, `128k`; 0 is a limit the catalog does not state. */
export const limitText = (n: number) => (
  <Text hasTabularNumbers color={n > 0 ? "primary" : "secondary"}>
    {kilo(n) ?? t("models.panel.noLimit")}
  </Text>
);

// Sort the value, not the label: `128k` would sort below `32k` as text.
const comparators: Partial<Record<string, TableSortComparator<ModelRow>>> = {
  id: (a, b) => a.id.localeCompare(b.id),
  name: (a, b) => a.name.localeCompare(b.name),
  context: (a, b) => a.context - b.context,
  output: (a, b) => a.output - b.output,
};

const aliasText = (row: ModelRow) =>
  row.aliases.length ? (
    <Text type={roles.textType.identifier}>{row.aliases.join(", ")}</Text>
  ) : (
    <Text color="secondary">{t("models.row.noAlias")}</Text>
  );

/** The stacked row: the ID over the provider and the status, with the action beside them. */
function Summary({ row }: { row: ModelRow }) {
  return (
    <HStack gap={2} vAlign="start" wrap="nowrap">
      <StackItem size="fill">
        <VStack gap={1}>
          <ModelId id={row.id} />
          <Text type={roles.textType.supporting} color="secondary">
            {t("models.row.summary", { family: label(row.channel), status: statusOf(row) })}
          </Text>
        </VStack>
      </StackItem>
      <StackItem size="static">
        <NextStep row={row} />
      </StackItem>
    </HStack>
  );
}

type Column = Omit<TableColumn<Item>, "renderCell"> & { renderCell: (row: ModelRow) => ReactNode };

/** The row's end: the menu, with the action before it unless the stacked row has that. */
const endColumn = (isStacked: boolean, actions: ModelActions): Column => ({
  key: "actions",
  width: pixel(isStacked ? layout.menuColumn : layout.actionMenuColumn),
  header: t("models.col.actions"),
  align: "end",
  renderCell: (row) => (
    <HStack gap={2} vAlign="center" hAlign="end" wrap="nowrap">
      {!isStacked && <NextStep row={row} />}
      <RowMenu row={row} actions={actions} />
    </HStack>
  ),
});

/** The columns a narrow list beside the open panel leaves out. */
const inPanel: readonly string[] = ["name", "context", "output"];

function columnsFor(shape: ListShape, hasPanel: boolean, actions: ModelActions): Column[] {
  const isStacked = shape === "stacked";
  const id: Column = {
    key: "id",
    // The shares fit a usual ID and name on one line at a laptop's width.
    width: share(10),
    header: t("models.col.model"),
    sortable: true,
    renderCell: (row) => (isStacked ? <Summary row={row} /> : <ModelId id={row.id} />),
  };
  const end = endColumn(isStacked, actions);
  if (isStacked) return [id, end];
  const columns: Column[] = [
    id,
    {
      key: "name",
      width: share(7),
      header: t("models.col.name"),
      sortable: true,
      renderCell: (row) => row.name,
    },
    {
      key: "channel",
      width: providerShare,
      header: t("models.col.family"),
      renderCell: (row) => (
        <ProviderLabel provider={row.channel} color="secondary">
          <Text maxLines={1}>{label(row.channel)}</Text>
        </ProviderLabel>
      ),
    },
    { key: "aliases", width: share(5), header: t("models.col.aliases"), renderCell: aliasText },
    {
      key: "status",
      width: share(7),
      header: t("models.col.status"),
      renderCell: (row) => (
        <StatusLamp status={stepLook[modelStepOf(row)].status} label={statusOf(row)} />
      ),
    },
    {
      key: "context",
      width: pixel(layout.shortValueColumn),
      header: t("models.panel.context"),
      align: "end",
      sortable: true,
      renderCell: (row) => limitText(row.context),
    },
    {
      key: "output",
      width: pixel(layout.shortValueColumn),
      header: t("models.col.output"),
      align: "end",
      sortable: true,
      renderCell: (row) => limitText(row.output),
    },
    end,
  ];
  const isSqueezed = hasPanel && shape === "tight";
  return isSqueezed ? columns.filter((c) => !inPanel.includes(c.key)) : columns;
}

/** A header's cell for a group, and the row activation for a model. */
function useRowPlugin(
  openKey: string | undefined,
  onOpen: (row: ModelRow) => void,
  onFold: (step: ModelStep) => void,
) {
  const activation = useRowActivation<ModelRow>(openKey, onOpen);
  return useMemo<TablePlugin<Item>>(
    () => ({
      transformBodyRow: (props, item, index) => {
        if (item.kind === "model")
          return activation.transformBodyRow?.(props, item.row, index) ?? props;
        const { step, count, isFolded } = item;
        return {
          ...props,
          children: (
            <GroupHeader
              step={step}
              count={count}
              label={t("models.step.header", { step: stepName(step), count })}
              isFolded={isFolded}
              onFold={onFold}
            />
          ),
        };
      },
    }),
    [activation, onFold],
  );
}

function NoModels({ isFiltered, onClear }: { isFiltered: boolean; onClear: () => void }) {
  return isFiltered ? (
    <EmptyState
      icon={<Icon icon={icons.search} size="lg" />}
      title={t("models.empty.noMatch")}
      headingLevel={roles.heading.section}
      actions={<Button label={t("models.empty.clear")} variant="secondary" onClick={onClear} />}
    />
  ) : (
    <EmptyState
      icon={<Icon icon={icons.models} size="lg" />}
      title={t("models.empty.catalog")}
      headingLevel={roles.heading.section}
    />
  );
}

type CatalogProps = {
  /** Undefined until the catalogs, and what says which models can be served, are read. */
  rows: ModelRow[] | undefined;
  isFiltered: boolean;
  page: number;
  openKey: string | undefined;
  actions: ModelActions;
  onOpen: (row: ModelRow) => void;
  onPage: (page: number) => void;
  onClear: () => void;
};

/** The list, laid out for its own width; the element measured stays while the rows load. */
export function CatalogTable(props: CatalogProps) {
  const isMobile = useAppShellMobile().isMobile;
  const [ref, shape] = useListShape();
  return (
    <VStack gap={0} ref={ref}>
      <Catalog {...props} shape={isMobile ? "stacked" : shape} />
    </VStack>
  );
}

function Catalog({
  shape,
  rows,
  isFiltered,
  page,
  openKey,
  actions,
  onOpen,
  onPage,
  onClear,
}: CatalogProps & { shape: ListShape }) {
  const { folded, onFold } = useFolded<ModelStep>();
  const plugin = useRowPlugin(openKey, onOpen, onFold);
  const columns = columnsFor(shape, !!openKey, actions);
  const { sortedData, sortConfig } = useTableSortableState<ModelRow>({
    data: rows ?? [],
    comparators,
  });
  const sort = useTableSortable<Item>(sortConfig);
  if (!rows)
    return (
      <SkeletonTable
        headers={columns.map((c) => (typeof c.header === "string" ? c.header : c.key))}
      />
    );
  if (!rows.length) return <NoModels isFiltered={isFiltered} onClear={onClear} />;
  const shown = pageItems(sortedData, page, folded);
  return (
    <VStack gap={roles.gap.card}>
      <Table<Item>
        data={shown.items}
        columns={columns.map(({ renderCell, ...column }): TableColumn<Item> => ({
          ...column,
          renderCell: (item) => (item.kind === "model" ? renderCell(item.row) : null),
        }))}
        idKey="key"
        density={roles.table.density}
        hasHover
        plugins={{ rows: plugin, sort }}
      />
      {shown.total > PAGE_SIZE && (
        <Pagination
          page={shown.page}
          onChange={onPage}
          totalItems={shown.total}
          pageSize={PAGE_SIZE}
          label={t("models.page.pages")}
        />
      )}
    </VStack>
  );
}
