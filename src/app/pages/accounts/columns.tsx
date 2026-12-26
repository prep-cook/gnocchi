// The columns of a card's table. Three lines run down every card: the provider's mark and the
// checkboxes, its name and the rows' names, its chevron and the rows' last buttons.
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { icons } from "../../../components/icons.ts";
import { headerState, rowButtonOf, tick, type Item } from "../../../features/accounts";
import type { Row } from "../../../lib/accountRows.ts";
import { planName, recentMinutes } from "../../../lib/credentials.ts";
import { t } from "../../../lib/i18n.ts";
import { layout } from "../../../themes/site/layout.ts";
import {
  Left,
  Name,
  OnOff,
  Requests,
  RowButton,
  RowMenu,
  State,
  tone,
  type CellProps,
  type Shape,
} from "./cells.tsx";
import type { AccountsState } from "./useAccountsPage.ts";

export const styles = stylex.create({
  fixed: { flexShrink: 0 },
  // The library centres a checkbox in its column, and the type icon starts with the name column;
  // these put both on the centre line of the card's mark.
  // A row's cell starts its content further in than the header's cell does.
  onTile: { position: "relative", insetInlineStart: "var(--spacing-1)" },
  onTileHeader: { position: "relative", insetInlineStart: "var(--spacing-2)" },
  // The names start under the card's name, inside the first cell's own inset.
  underName: { position: "relative", insetInlineStart: "calc(-1 * var(--spacing-4))" },
  // A row's last button ends where the header's chevron does.
  underChevron: {
    position: "relative",
    insetInlineStart: "calc(var(--spacing-2) + var(--border-width))",
  },
  underChevronNarrow: { position: "relative", insetInlineStart: "var(--spacing-3)" },
  boxUnderTile: { position: "relative", insetInlineStart: "calc(-1 * var(--spacing-2))" },
  underTile: { position: "relative", insetInlineStart: "calc(-1 * var(--spacing-1))" },
});

export type ColumnsProps = {
  page: AccountsState;
  shape: Shape;
  /** The accounts the card lists, drawn or not: what its header checkbox speaks for. */
  listed: Row[];
  /** The provider's name, for the header checkbox of a phone. */
  name: string;
  /** Every row is a key group. */
  hasOnlyKeys?: boolean;
};

const hidden = (label: string) => <VisuallyHidden>{label}</VisuallyHidden>;

/** A phone row's start, under the mark of the card: the type, or the checkbox. */
const lead = (children?: ReactNode, isBox = false) => (
  <HStack width={layout.cardLeadNarrow} vAlign="center" xstyle={styles.fixed}>
    <HStack xstyle={isBox ? styles.boxUnderTile : styles.underTile}>{children}</HStack>
  </HStack>
);

const typeIcon = (item: Item) => (
  <Icon icon={item.row ? icons.account : icons.keys} size="sm" color="secondary" />
);
/** An account's plan where the server names one. */
const typeWord = (item: Item) =>
  item.row ? planName(item.row.account) || t("accounts.columns.account") : t("accounts.type.key");

function box(props: ColumnsProps, rows: Row[], label: string) {
  const { selected, setSelected } = props.page.selection;
  return (
    <CheckboxInput
      label={label}
      isLabelHidden
      value={headerState(rows, selected)}
      onChange={(on) => setSelected((now) => tick(now, rows, on))}
    />
  );
}

/** The name of a phone's row, with its state and a sign-in under it. */
function NarrowName({ item, props }: { item: Item; props: ColumnsProps }) {
  const { page, shape } = props;
  return (
    <HStack vAlign="start">
      {lead(
        shape.isPicking && item.row ? box(props, [item.row], item.row.name) : typeIcon(item),
        shape.isPicking && !!item.row,
      )}
      <StackItem size="fill">
        <VStack gap={1} hAlign="start">
          <Name item={item} page={page} />
          <State item={item} page={page} />
          {item.row && rowButtonOf(item.row) === "signIn" && (
            <RowButton row={item.row} page={page} />
          )}
        </VStack>
      </StackItem>
    </HStack>
  );
}

function switchColumn({ page, shape }: ColumnsProps): TableColumn<Item> {
  return {
    key: "switch",
    header: hidden(t("accounts.actions.enable")),
    width: pixel(shape.isNarrow ? layout.columns.switchNarrow : layout.columns.switch),
    renderCell: (item) => <OnOff item={item} page={page} />,
  };
}

function actionColumn({ page, shape }: ColumnsProps): TableColumn<Item> {
  const under = shape.isNarrow ? styles.underChevronNarrow : styles.underChevron;
  const align = shape.isNarrow ? "center" : "end";
  return {
    key: "actions",
    header: hidden(t("accounts.columns.actions")),
    width: pixel(shape.isNarrow ? layout.columns.cardMenuNarrow : layout.columns.cardActions),
    align,
    renderCell: (item) => (
      <HStack hAlign={align} xstyle={under}>
        <RowMenu item={item} page={page} shape={shape} />
      </HStack>
    ),
  };
}

function narrowColumns(props: ColumnsProps): TableColumn<Item>[] {
  const { page, shape, listed, name } = props;
  const isBoxed = shape.isPicking && listed.length > 0;
  const columns: TableColumn<Item>[] = [
    {
      key: "name",
      header: (
        <HStack vAlign="center">
          {lead(isBoxed && box(props, listed, t("accounts.list.selectAll", { name })), true)}
          {t("accounts.columns.account")}
        </HStack>
      ),
      width: proportional(1),
      renderCell: (item) => <NarrowName item={item} props={props} />,
    },
    {
      key: "left",
      header: t("accounts.columns.leftShort"),
      width: pixel(layout.columns.percentNarrow),
      align: "end",
      renderCell: (item) => <Left item={item} page={page} isNarrow />,
    },
  ];
  return shape.isPicking ? columns : [...columns, switchColumn(props), actionColumn(props)];
}

/** The type as an icon and a word, or where the card is tight as the icon alone. */
function typeColumn({ shape }: ColumnsProps): TableColumn<Item> {
  const { isTight } = shape;
  return {
    key: "type",
    header: isTight ? hidden(t("accounts.columns.type")) : t("accounts.columns.type"),
    width: pixel(isTight ? layout.columns.typeIcon : layout.columns.type),
    renderCell: (item) => (
      <HStack gap={2} vAlign="center">
        {typeIcon(item)}
        {isTight ? (
          hidden(typeWord(item))
        ) : (
          <Text color={tone(item)} maxLines={1}>
            {typeWord(item)}
          </Text>
        )}
      </HStack>
    ),
  };
}

/** "Requests", with the period that the server's history counts in a tooltip and its name. */
function requestsHeader({ rows, groups }: AccountsState) {
  const minutes = recentMinutes([
    ...rows.map((r) => r.buckets),
    ...groups.entries.map((e) => e.traffic),
  ]);
  if (!minutes) return t("accounts.columns.requests");
  const period = t("accounts.panel.recent", { minutes });
  return (
    <>
      <Tooltip content={period} hasHoverIndication={false}>
        {t("accounts.columns.requests")}
      </Tooltip>
      <VisuallyHidden>{period}</VisuallyHidden>
    </>
  );
}

/** The state, and at the end of its column the button for what it asks. */
function StateWithButton({ item, page }: CellProps) {
  const button = item.row && rowButtonOf(item.row) && <RowButton row={item.row} page={page} />;
  const state = <State item={item} page={page} cooling="short" />;
  if (!button) return state;
  return (
    <HStack gap={2} vAlign="center">
      <StackItem size="fill">{state}</StackItem>
      {button}
    </HStack>
  );
}

/**
 * The name, and where the card is narrow the state and its button under it. The link stays the same
 * element in both, so that it keeps the focus when the details close and the card widens.
 */
function NameCell({ item, page, isCompact }: CellProps & { isCompact: boolean }) {
  return (
    <VStack gap={1} hAlign="start">
      <Name item={item} page={page} />
      {isCompact && (
        <HStack gap={2} vAlign="center" wrap="wrap">
          <State item={item} page={page} cooling="short" />
          {item.row && <RowButton row={item.row} page={page} />}
        </HStack>
      )}
    </VStack>
  );
}

const fluid = (share: number, minWidth: number = layout.columns.cardFluid) =>
  proportional(share, { minWidth });

/** A card of key groups alone has no quota anywhere: its column says what the groups hold. */
function leftHeader({ shape, hasOnlyKeys }: ColumnsProps) {
  if (shape.isCompact)
    return hasOnlyKeys ? hidden(t("accounts.columns.leftShort")) : t("accounts.columns.leftShort");
  return hasOnlyKeys ? t("providers.table.keys") : t("accounts.columns.left");
}

function wideColumns(props: ColumnsProps): TableColumn<Item>[] {
  const { page, shape, hasOnlyKeys } = props;
  const name: TableColumn<Item> = {
    key: "name",
    header: <HStack xstyle={styles.underName}>{t("accounts.columns.account")}</HStack>,
    // Of the free width, the name takes more than the quota bar.
    width: fluid(shape.isCompact ? 1 : 7),
    renderCell: (item) => (
      <HStack vAlign="center" xstyle={styles.underName}>
        <StackItem size="fill">
          <NameCell item={item} page={page} isCompact={shape.isCompact} />
        </StackItem>
      </HStack>
    ),
  };
  const state: TableColumn<Item> = {
    key: "state",
    header: t("accounts.columns.status"),
    width: pixel(layout.columns.state),
    renderCell: (item) => <StateWithButton item={item} page={page} />,
  };
  const left: TableColumn<Item> = {
    key: "left",
    header: leftHeader(props),
    width: shape.isCompact
      ? pixel(layout.columns.percentCompact)
      : fluid(4, layout.columns.cardQuota),
    align: hasOnlyKeys && !shape.isCompact ? "start" : "end",
    renderCell: (item) => <Left item={item} page={page} isNarrow={shape.isCompact} />,
  };
  const requests: TableColumn<Item> = {
    key: "requests",
    header: requestsHeader(page),
    width: pixel(layout.columns.count),
    align: "end",
    renderCell: (item) => <Requests item={item} />,
  };
  const controls = [switchColumn(props), actionColumn(props)];
  return [
    name,
    typeColumn(props),
    ...(shape.isCompact ? [] : [state]),
    left,
    ...(shape.isTight ? controls : [requests, ...controls]),
  ];
}

/** The checkbox column's place in a card that has no checkbox, so its names start where others do. */
const noBoxes: TableColumn<Item> = {
  key: "selection",
  header: "",
  width: pixel(layout.columns.cardSelect),
  renderCell: () => null,
};

/** The columns of a card; where it has checkboxes, the table's selection adds their column. */
export function columnsOf(props: ColumnsProps): TableColumn<Item>[] {
  if (props.shape.isNarrow) return narrowColumns(props);
  const columns = wideColumns(props);
  return props.listed.length ? columns : [noBoxes, ...columns];
}
