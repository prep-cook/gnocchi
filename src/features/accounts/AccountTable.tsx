// The account list: table-inbox's table (`balanced` density, no column dividers, every row a
// doorway to the detail: click, Enter or Space, Escape closes it; the row keys are
// `components/rowKeys.ts`, shared with Provider keys) under incident-console's group headers, which
// fold. Deviations: the stacked rows keep their checkbox, which the template drops, so batch
// actions still reach every account on a phone; the grouping is not `useTableGroupedRows`, which
// renders every row. Astryx Table's own windowing takes rows of one height only, so the body is
// windowed with @tanstack/react-virtual as LogRows.tsx does it: the table gets the headers and
// rows in view, and the open and focused ones wherever they are, with spacer rows as tall as
// those left out.
import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import * as stylex from "@stylexjs/stylex";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import {
  Table,
  TableCell,
  useTableSelectionState,
  type TablePlugin,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import type { ListShape } from "../../components/listShape.ts";
import { isRowItself, onRowKey, rowAt, useReturnFocus } from "../../components/rowKeys.ts";
import { rowStyles } from "../../components/rowStyles.ts";
import { stepIcon, stepName } from "../../components/steps.ts";
import { useFocused, type FocusStore } from "../../components/useHeldPlaces.ts";
import { scrollParent, useScrollMargin } from "../../components/useScrollMargin.ts";
import type { Row } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import type { Step } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";
import { columnsOf, type RowActions } from "./accountColumns.tsx";
import { entriesOf, itemsOf, whereIs, withHeld, type Entry, type Item } from "./entries.ts";

const styles = stylex.create({
  spacer: (height: number) => ({ height, paddingBlock: 0 }),
  // A group's band, as Payload rules draws it.
  group: { backgroundColor: colorVars["--color-background-muted"] },
});

// First guesses for the heights; every rendered row is measured, so they only steer the scrollbar
// until then.
const ROW_ESTIMATE = 64;
const STACKED_ESTIMATE = 116;
const GROUP_ESTIMATE = 48;
const OVERSCAN = 8;

export type TableProps = {
  /** Every account the filters leave: what select-all takes, folded groups included. */
  scope: Row[];
  groups: ReadonlyMap<Step, Row[]>;
  folded: ReadonlySet<Step>;
  onFold: (step: Step) => void;
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  openId: string;
  /** Whose row stays drawn wherever it is listed, as the open one's does. */
  focus: FocusStore;
  onToggle: (row: Row) => void;
  actions: RowActions;
  now: number;
  shape: ListShape;
};

function useColumns({ scope, selected, setSelected, now, shape, actions }: TableProps) {
  const { selectionConfig: selection } = useTableSelectionState<Row>({
    data: scope,
    idKey: "key",
    selectedKeys: selected,
    setSelectedKeys: setSelected,
  });
  const isAll = selection.getIsAllSelected();
  return useMemo(
    () => columnsOf({ selection, isAll, now, shape, actions }),
    [selection, isAll, now, shape, actions],
  );
}

function GroupHeader({
  entry,
  onFold,
}: {
  entry: Extract<Entry, { kind: "group" }>;
  onFold: (step: Step) => void;
}) {
  const { step, count, isFolded } = entry;
  return (
    <Button
      label={t("accounts.table.group", { group: stepName(step), count })}
      variant="ghost"
      size="sm"
      aria-expanded={!isFolded}
      onClick={() => onFold(step)}
    >
      <HStack gap={2} vAlign="center" wrap="nowrap">
        <Icon icon={isFolded ? ChevronRight : ChevronDown} size="sm" color="secondary" />
        <Icon {...stepIcon(step)} size="sm" />
        <Text type={roles.textType.body} weight={roles.textWeight.emphasis}>
          {stepName(step)}
        </Text>
        <Badge variant="neutral" label={String(count)} />
      </HStack>
    </Button>
  );
}

/** The template's row activation, the group headers, and what the virtualizer measures. */
function useRowPlugin(
  { openId, onToggle, onFold }: TableProps,
  measure: (el: HTMLTableRowElement | null) => void,
  moveTo: (order: number) => void,
) {
  return useMemo<TablePlugin<Item>>(
    () => ({
      transformBodyRow: (props, item) => {
        if (item.kind === "spacer")
          return {
            ...props,
            htmlProps: { ...props.htmlProps, "aria-hidden": true },
            children: <TableCell colSpan={999} xstyle={styles.spacer(item.height)} />,
          };
        // The table counts its rows on from the first, which is wrong past a spacer.
        const place = { "data-index": item.index, "aria-rowindex": item.index + 1 };
        if (item.kind === "group")
          return {
            ...props,
            ref: measure,
            htmlProps: { ...props.htmlProps, ...place, "data-group": item.step },
            children: (
              <TableCell colSpan={999} xstyle={styles.group}>
                <GroupHeader entry={item} onFold={onFold} />
              </TableCell>
            ),
          };
        const { row, order } = item;
        const isOpen = row.id === openId;
        return {
          ...props,
          ref: measure,
          htmlProps: {
            ...props.htmlProps,
            ...place,
            "data-account": row.id,
            tabIndex: 0,
            "aria-current": isOpen ? true : undefined,
            onClick: (event) => {
              if (isRowItself(event.target)) onToggle(row);
            },
            onKeyDown: (event) =>
              onRowKey(event, { index: order, isOpen, toggle: () => onToggle(row) }, moveTo),
          },
          xstyle: props.xstyle.concat(
            isOpen ? [rowStyles.clickableRow, rowStyles.activeRow] : rowStyles.clickableRow,
          ),
        };
      },
    }),
    [openId, onToggle, onFold, measure, moveTo],
  );
}

type Listed = ReturnType<typeof entriesOf>;

/**
 * The windowed list's focus: closing the panel scrolls the row that opened it into the window and
 * focuses it, or the header of the group it is folded into; a move to a row outside the window
 * scrolls it in first and focuses it once it is rendered.
 */
function useRowFocus(
  { groups, openId }: TableProps,
  { entries, accountsAt }: Listed,
  holder: HTMLElement | null,
  scrollToIndex: (index: number) => void,
) {
  const reveal = useCallback(
    (id: string) => {
      const place = whereIs(id, entries, groups);
      if (place) scrollToIndex(place.index);
      return !!place;
    },
    [entries, groups, scrollToIndex],
  );
  const rowOf = useCallback(
    (id: string) => {
      const step = whereIs(id, entries, groups)?.step;
      const inBody = step
        ? `tr[data-group="${step}"] button`
        : `tr[data-account="${CSS.escape(id)}"]`;
      return holder?.querySelector<HTMLElement>(`tbody ${inBody}`) ?? null;
    },
    [entries, groups, holder],
  );
  useReturnFocus(openId, reveal, rowOf);
  return useCallback(
    (order: number) => {
      const to = accountsAt[Math.max(0, Math.min(accountsAt.length - 1, order))];
      const rendered = rowAt(holder, to);
      if (rendered) return rendered.focus();
      scrollToIndex(to);
      let tries = 60;
      const focus = () => {
        const row = rowAt(holder, to);
        if (row) row.focus();
        else if (tries-- > 0) requestAnimationFrame(focus);
      };
      requestAnimationFrame(focus);
    },
    [accountsAt, holder, scrollToIndex],
  );
}

/** The entries in view and the held ones, with spacers as tall as those left out. */
function useWindow(entries: Entry[], shape: ListShape, held: readonly string[]) {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [holder, setHolder] = useState<HTMLElement | null>(null);
  const anchor = useCallback((el: HTMLElement | null) => {
    setHolder(el);
    setScroller(scrollParent(el));
    setBody(el?.querySelector("tbody") ?? null);
  }, []);
  const margin = useScrollMargin(scroller, body);
  const rowEstimate = shape === "stacked" ? STACKED_ESTIMATE : ROW_ESTIMATE;
  // eslint-disable-next-line react-hooks/incompatible-library -- the virtualizer's functions are read on every render, which is what this table wants
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scroller,
    estimateSize: (i) => (entries[i].kind === "group" ? GROUP_ESTIMATE : rowEstimate),
    overscan: OVERSCAN,
    scrollMargin: margin,
    getItemKey: (i) => entries[i].key,
    rangeExtractor: (range) => withHeld(defaultRangeExtractor(range), entries, held),
  });
  const drawn = virtualizer.getVirtualItems();
  // Nothing is drawn before the scroller is known; a spacer then would only flash.
  const items = itemsOf(entries, drawn, margin, drawn.length ? virtualizer.getTotalSize() : 0);
  const scrollToIndex = useCallback(
    (index: number) => virtualizer.scrollToIndex(index, { align: "auto" }),
    [virtualizer],
  );
  return {
    anchor,
    holder,
    items,
    scrollToIndex,
    measure: virtualizer.measureElement,
  };
}

export function AccountTable(props: TableProps) {
  const { groups, folded, shape, openId } = props;
  const columns = useColumns(props);
  const listed = useMemo(() => entriesOf(groups, folded), [groups, folded]);
  const { entries } = listed;
  // Read here and not on the page: the window moves without drawing the page.
  const held = [openId, useFocused(props.focus)];
  const { anchor, holder, items, scrollToIndex, measure } = useWindow(entries, shape, held);
  const moveTo = useRowFocus(props, listed, holder, scrollToIndex);
  const rowPlugin = useRowPlugin(props, measure, moveTo);
  const plugins = useMemo(() => ({ rows: rowPlugin }), [rowPlugin]);
  return (
    <VStack gap={0} ref={anchor}>
      <Table<Item>
        data={items}
        columns={columns}
        idKey="key"
        density={roles.table.density}
        dividers="rows"
        hasHover
        verticalAlign="top"
        plugins={plugins}
        rowCount={entries.length}
      />
    </VStack>
  );
}
