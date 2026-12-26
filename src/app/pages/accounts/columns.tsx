// The columns of a card's table. Three lines run down every card: the provider's mark and the
// checkboxes, its name and the rows' names, its chevron and the rows' last buttons.
import { useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from "react";
import * as stylex from "@stylexjs/stylex";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { icons } from "../../../components/icons.ts";
import { headerState, tick } from "../../../features/accounts";
import { planName } from "../../../lib/credentials.ts";
import { t } from "../../../lib/i18n.ts";
import { layout } from "../../../themes/site/layout.ts";
import {
  buttonOf,
  Left,
  Name,
  OnOff,
  Requests,
  RowButton,
  RowLink,
  RowMenu,
  State,
  tone,
  type CellProps,
  type Shape,
} from "./cells.tsx";
import type { Ticks } from "./ticks.ts";
import type { DrawnItem } from "./useAccountsPage.ts";
import type { CardsPage } from "./useCardsPage.ts";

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
  page: CardsPage;
  shape: Shape;
  /** Every row is a key group. */
  hasOnlyKeys?: boolean;
  /** The checkboxes in the first column while a phone selects several. */
  boxes?: Boxes;
};

type Boxes = {
  /**
   * The selection, and the rows the card lists. A store, so that a tick draws the boxes it changed
   * and no row: the columns stay as they are.
   */
  ticks: Ticks;
  /** The provider's name, for the header checkbox. */
  name: string;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
};

const hidden = (label: string) => <VisuallyHidden>{label}</VisuallyHidden>;

/** A phone row's start, under the mark of the card: the type, or the checkbox. */
const lead = (children?: ReactNode, isBox = false) => (
  <HStack width={layout.cardLeadNarrow} vAlign="center" xstyle={styles.fixed}>
    <HStack xstyle={isBox ? styles.boxUnderTile : styles.underTile}>{children}</HStack>
  </HStack>
);

const typeIcon = (item: DrawnItem) => (
  <Icon icon={item.row ? icons.account : icons.keys} size="sm" color="secondary" />
);
/** An account's plan where the server names one. */
const typeWord = (item: DrawnItem) =>
  item.row ? planName(item.row.account) || t("accounts.columns.account") : t("accounts.type.key");

/** The checkbox of the row `id`, or without one the header's, which speaks for every listed row. */
function Box({ boxes, id, label }: { boxes: Boxes; id?: string; label: string }) {
  const { ticks, setSelected } = boxes;
  const idsNow = () => (id === undefined ? ticks.get().listed : [id]);
  const value = useSyncExternalStore(ticks.subscribe, () =>
    headerState(idsNow(), ticks.get().selected),
  );
  return (
    <CheckboxInput
      label={label}
      isLabelHidden
      value={value}
      onChange={(on) => setSelected((now) => tick(now, idsNow(), on))}
    />
  );
}

/**
 * The name, and on a phone or where the card is narrow its state under it, followed by what the
 * state asks for: on a phone only a sign-in, as the menu holds the rest. The link stays the same element in all three, so that it keeps the focus when the
 * details open or close and the card changes its width.
 */
function NameCell({ item, props }: { item: DrawnItem; props: ColumnsProps }) {
  const { page, shape, boxes } = props;
  return (
    <HStack
      vAlign={shape.isNarrow ? "start" : "center"}
      xstyle={shape.isNarrow ? undefined : styles.underName}
    >
      {shape.isNarrow &&
        lead(
          boxes ? (
            <Box boxes={boxes} id={item.id} label={item.row ? item.row.name : item.entry.name} />
          ) : (
            typeIcon(item)
          ),
          !!boxes,
        )}
      <StackItem size="fill">
        <VStack gap={1} hAlign="start">
          <Name item={item} />
          {(shape.isNarrow || shape.isCompact) && (
            <HStack gap={2} vAlign="center" width="100%">
              <State item={item} cooling={shape.isNarrow ? "whole" : "short"} />
              {buttonOf(item) && (!shape.isNarrow || buttonOf(item) === "signIn") && (
                <HStack xstyle={styles.fixed}>
                  <RowLink item={item} page={page} />
                </HStack>
              )}
            </HStack>
          )}
        </VStack>
      </StackItem>
    </HStack>
  );
}

function switchColumn({ page, shape }: ColumnsProps): TableColumn<DrawnItem> {
  return {
    key: "switch",
    header: hidden(t("accounts.actions.enable")),
    width: pixel(shape.isNarrow ? layout.columns.switchNarrow : layout.columns.switch),
    renderCell: (item) => <OnOff item={item} page={page} />,
  };
}

function actionColumn({ page, shape }: ColumnsProps): TableColumn<DrawnItem> {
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

function narrowColumns(props: ColumnsProps): TableColumn<DrawnItem>[] {
  const { shape, boxes } = props;
  const columns: TableColumn<DrawnItem>[] = [
    {
      key: "name",
      header: (
        <HStack vAlign="center">
          {lead(
            boxes && (
              <Box boxes={boxes} label={t("accounts.list.selectAll", { name: boxes.name })} />
            ),
            true,
          )}
          {t("accounts.columns.account")}
        </HStack>
      ),
      width: proportional(1),
      renderCell: (item) => <NameCell item={item} props={props} />,
    },
    {
      key: "left",
      header: t("accounts.columns.leftShort"),
      width: pixel(layout.columns.percentNarrow),
      align: "end",
      renderCell: (item) => <Left item={item} isNarrow />,
    },
  ];
  return shape.isPicking ? columns : [...columns, switchColumn(props), actionColumn(props)];
}

/** The type as an icon and a word, or where the card is tight as the icon alone. */
function typeColumn({ shape }: ColumnsProps): TableColumn<DrawnItem> {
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
function requestsHeader({ minutes }: CardsPage) {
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
  const button = buttonOf(item) && <RowButton item={item} page={page} />;
  const state = <State item={item} cooling="short" />;
  if (!button) return state;
  return (
    <HStack gap={2} vAlign="center">
      <StackItem size="fill">{state}</StackItem>
      {button}
    </HStack>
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

function wideColumns(props: ColumnsProps): TableColumn<DrawnItem>[] {
  const { page, shape, hasOnlyKeys } = props;
  const name: TableColumn<DrawnItem> = {
    key: "name",
    header: <HStack xstyle={styles.underName}>{t("accounts.columns.account")}</HStack>,
    // Of the free width, the name takes more than the quota bar.
    width: fluid(shape.isCompact ? 1 : 7),
    renderCell: (item) => <NameCell item={item} props={props} />,
  };
  const state: TableColumn<DrawnItem> = {
    key: "state",
    header: t("accounts.columns.status"),
    width: pixel(layout.columns.state),
    renderCell: (item) => <StateWithButton item={item} page={page} />,
  };
  const left: TableColumn<DrawnItem> = {
    key: "left",
    header: leftHeader(props),
    width: shape.isCompact
      ? pixel(layout.columns.percentCompact)
      : fluid(4, layout.columns.cardQuota),
    align: hasOnlyKeys && !shape.isCompact ? "start" : "end",
    renderCell: (item) => <Left item={item} isNarrow={shape.isCompact} />,
  };
  const requests: TableColumn<DrawnItem> = {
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

/**
 * The columns of a card; on a wide card the table's selection adds the checkboxes' one. New columns
 * draw every row again.
 */
export function columnsOf(props: ColumnsProps): TableColumn<DrawnItem>[] {
  return props.shape.isNarrow ? narrowColumns(props) : wideColumns(props);
}
