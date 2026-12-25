// One provider's accounts.
import {
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import {
  pixel,
  proportional,
  useTableSelection,
  useTableSortable,
  useTableSortableState,
  type TableColumn,
  type TablePlugin,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { AccountState } from "../../components/AccountState.tsx";
import { resetLine } from "../../components/accountWords.ts";
import { quotaWhy } from "../../components/QuotaWindow.tsx";
import type { Item } from "../../components/windowed.ts";
import { WindowedTable } from "../../components/WindowedTable.tsx";
import type { ListView, Row } from "../../lib/accountRows.ts";
import { sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { barVariant } from "../../lib/triage.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AccountMenu, type AccountProps } from "./AccountMenu.tsx";
import {
  accountHref,
  comparators,
  notShown,
  sortOf,
  sortParam,
  tick,
  type SortKey,
} from "./rows.ts";

/**
 * What is left of the tightest quota, as a bar and a number; only a low one takes a colour, and
 * says when it comes back. The bar gives way to those words, so the row stays one line tall.
 */
function QuotaLeft({ row, now }: { row: Row; now: number }) {
  const { left, why } = row.view;
  const reset = resetLine(row.view, now);
  if (left === null)
    return (
      <Text type={roles.textType.supporting} color="secondary" maxLines={1}>
        {quotaWhy(why)}
      </Text>
    );
  return (
    <HStack gap={3} vAlign="center">
      <StackItem size="fill">
        <ProgressBar
          label={t("accounts.table.leftOf", { name: row.name })}
          isLabelHidden
          value={left}
          variant={barVariant(100 - left)}
        />
      </StackItem>
      {reset && (
        <Text type={roles.textType.supporting} color="secondary" maxLines={1}>
          {reset}
        </Text>
      )}
      <VStack width={layout.columns.percent} hAlign="end">
        <Percent row={row} />
      </VStack>
    </HStack>
  );
}

const Percent = ({ row }: { row: Row }) => (
  <Text hasTabularNumbers>
    {row.view.left === null
      ? t("accounts.table.none")
      : t("accounts.table.percent", { left: Math.floor(row.view.left) })}
  </Text>
);

type TableProps = Omit<AccountProps, "row"> & {
  /** The search, the filter and the sort, which a link to an account keeps. */
  view: ListView;
  setView: (changes: ListView) => void;
  openId: string;
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  isNarrow: boolean;
};

type Cell = (row: Row) => ReactNode;

const narrowColumns = (nameAndState: Cell): TableColumn<Row>[] => [
  {
    key: "name",
    header: t("accounts.columns.account"),
    width: proportional(1),
    renderCell: nameAndState,
  },
  {
    key: "left",
    header: t("accounts.columns.leftShort"),
    width: pixel(layout.columns.countNarrow),
    align: "end",
    renderCell: (row) => <Percent row={row} />,
  },
];

const wideColumns = (name: Cell, state: Cell, left: Cell): TableColumn<Row>[] => [
  {
    key: "name",
    header: t("accounts.columns.account"),
    width: proportional(2),
    sortable: true,
    renderCell: name,
  },
  {
    key: "state",
    header: t("accounts.columns.status"),
    width: proportional(1),
    sortable: true,
    renderCell: state,
  },
  {
    key: "left",
    header: t("accounts.columns.left"),
    width: proportional(1),
    sortable: true,
    renderCell: left,
  },
  {
    key: "requests",
    header: t("accounts.columns.requests"),
    width: pixel(layout.columns.count),
    align: "end",
    sortable: true,
    renderCell: (row) => (
      <Text hasTabularNumbers>
        {row.buckets
          ? t("accounts.table.count", { count: sum(row.buckets.total) })
          : t("accounts.table.none")}
      </Text>
    ),
  },
];

export function columnsOf(
  props: Omit<TableProps, "setView" | "selected" | "setSelected">,
): TableColumn<Row>[] {
  const { isNarrow, openId, view, now } = props;
  const name = (row: Row) => (
    <Link
      href={accountHref(row, view)}
      color="primary"
      maxLines={1}
      data-account={row.id}
      aria-current={row.id === openId ? true : undefined}
    >
      {row.name}
    </Link>
  );
  const state = (row: Row) => <AccountState row={row} now={now} />;
  const left = (row: Row) => <QuotaLeft row={row} now={now} />;
  const menu: TableColumn<Row> = {
    key: "actions",
    header: <VisuallyHidden>{t("accounts.columns.actions")}</VisuallyHidden>,
    width: pixel(layout.columns.menu),
    renderCell: (row) => <AccountMenu {...props} row={row} />,
  };
  const nameAndState = (row: Row) => (
    <VStack gap={1}>
      {name(row)}
      <AccountState row={row} now={now} hasReset />
    </VStack>
  );
  return isNarrow
    ? [...narrowColumns(nameAndState), menu]
    : [...wideColumns(name, state, left), menu];
}

// The checkbox column's own width ignores the page's padding.
const flushSelection: TablePlugin<Item<Row>> = {
  transformColumns: ([first, ...rest]) =>
    first ? [{ ...first, width: pixel(layout.columns.selection) }, ...rest] : rest,
};

/**
 * The checkboxes. The one in the header speaks for every listed account, drawn or not, and leaves
 * the selected ones that the search or the filter hides as they are.
 */
function useSelection({ shown, selected, setSelected }: TableProps) {
  const ticked = selected.size - notShown(selected, shown);
  const set = (rows: Row[], isOn: boolean) => setSelected((now) => tick(now, rows, isOn));
  return useTableSelection<Item<Row>>({
    getIsItemSelected: ({ row }) => !!row && selected.has(row.key),
    getIsItemSelectable: ({ row }) => !!row,
    getRowLabel: ({ row }) => row?.name ?? "",
    onSelectItem: ({ item, isSelected }) => item.row && set([item.row], isSelected),
    onSelectAll: ({ isAllSelected }) => set(shown, isAllSelected),
    getIsAllSelected: () => ticked > 0 && ticked === shown.length,
    getIsIndeterminate: () => ticked > 0 && ticked < shown.length,
  });
}

/** When the details close and take focus with them, focus goes back to the account's link. */
function useFocusBack(openId: string) {
  const was = useRef(openId);
  useEffect(() => {
    const closed = was.current;
    was.current = openId;
    if (!closed || openId) return;
    requestAnimationFrame(() => {
      // Only focus that the closing details dropped; a move made on purpose stays.
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`a[data-account="${CSS.escape(closed)}"]`)?.focus();
    });
  }, [openId]);
}

export function AccountTable(props: TableProps) {
  const { shown, openId, isNarrow, view, setView } = props;
  const sort = useMemo(() => [sortOf(view.sort)], [view.sort]);
  const { sortedData, sortConfig } = useTableSortableState<Row, SortKey>({
    data: shown,
    sort,
    onSortChange: ([next]) => setView({ sort: sortParam(next) }),
    comparators,
  });
  useFocusBack(openId);
  const selection = useSelection(props);
  const sortable = useTableSortable<Item<Row>, SortKey>(sortConfig);
  return (
    <WindowedTable
      rows={sortedData}
      keyOf={(row) => row.key}
      columns={columnsOf(props)}
      openKey={shown.find((row) => row.id === openId)?.key}
      isTwoLines={isNarrow}
      plugins={{ selection, flushSelection, sortable }}
    />
  );
}
