// One provider's card: a heading that folds it, then its accounts and key groups in one table.
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import * as stylex from "@stylexjs/stylex";
import { colorVars, radiusVars } from "@astryxdesign/core/theme/tokens.stylex";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Section } from "@astryxdesign/core/Section";
import { pixel, Table, useTableSelection, type TablePlugin } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { providerName } from "../../../components/keyFamilies.ts";
import { providerIcon } from "../../../components/ProviderIcon.tsx";
import { StateText, type State } from "../../../components/Titled.tsx";
import {
  headerState,
  nextOf,
  tick,
  type Item,
  type ProviderCard,
} from "../../../features/accounts";
import { t, type Locale } from "../../../lib/i18n.ts";
import { layout } from "../../../themes/site/layout.ts";
import { roles } from "../../../themes/site/roles.ts";
import type { Shape } from "./cells.tsx";
import { usePreferences } from "../../preferences.ts";
import { columnsOf, styles as columnStyles } from "./columns.tsx";
import { createTicks } from "./ticks.ts";
import type { DrawnItem } from "./useAccountsPage.ts";
import type { CardsPage } from "./useCardsPage.ts";

const styles = stylex.create({
  // The provider's mark on a tile.
  tile: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    borderRadius: radiusVars["--radius-inner"],
    backgroundColor: colorVars["--color-background-muted"],
  },
  // A Card takes its border out of its padding; a flush one with the inset inside must do the same.
  inset: { margin: "calc(-1 * var(--border-width))" },
  // The browser lays out and paints a card once it comes near the window. Its rows stay in the page
  // for the keyboard, a screen reader and the browser's own search.
  offscreen: (height: number) => ({
    contentVisibility: "auto",
    // Counted without the border, unlike the height.
    containIntrinsicBlockSize: `calc(${height}px - 2 * var(--border-width))`,
  }),
});

export const CardFrame = ({
  isNarrow,
  height,
  children,
  ...props
}: {
  isNarrow: boolean;
  /** About how tall it is; with it the browser leaves the card out while it is far from the window. */
  height?: number;
  children: ReactNode;
} & Pick<ComponentProps<typeof Card>, "ref" | "role" | "aria-label">) => (
  <Card
    padding={0}
    variant={isNarrow ? "transparent" : "default"}
    xstyle={height ? styles.offscreen(height) : undefined}
    {...props}
  >
    {/* The table reaches the card's edges through this inset, as through the card's own. */}
    <Section
      padding={isNarrow ? 0 : 2}
      variant="transparent"
      xstyle={isNarrow ? undefined : styles.inset}
    >
      {children}
    </Section>
  </Card>
);

/** The line a card folds and unfolds by: the mark and the name, then how many are usable. */
export function CardHeading({
  isNarrow,
  mark,
  name,
  summary,
}: {
  isNarrow: boolean;
  mark: ReactNode;
  name: ReactNode;
  summary: ReactNode;
}) {
  return (
    <HStack
      gap={2}
      vAlign="center"
      hAlign="between"
      width="100%"
      paddingBlock={2}
      paddingInlineStart={isNarrow ? 0 : 2}
      paddingInlineEnd={2}
    >
      <HStack gap={2} vAlign="center">
        <HStack width={layout.providerTile} height={layout.providerTile} xstyle={styles.tile}>
          {mark}
        </HStack>
        <VStack gap={0.5} hAlign="start">
          {name}
          {isNarrow && summary}
        </VStack>
      </HStack>
      {!isNarrow && summary}
    </HStack>
  );
}

/** What is wrong on the card; nothing where all of it is usable. */
function troubleOf(card: ProviderCard): { state: State; text: string } | undefined {
  const { total, ready, unknown, act, wait } = card;
  if (act) return { state: "attention", text: t("accounts.card.act", { count: act }) };
  if (wait) return { state: "waiting", text: t("accounts.card.wait", { count: wait }) };
  if (unknown) return { state: "info", text: t("accounts.card.unknown", { count: unknown }) };
  if (ready < total)
    return { state: "off", text: t("accounts.card.off", { count: total - ready }) };
}

function Summary({ card }: { card: ProviderCard }) {
  const trouble = troubleOf(card);
  return (
    <HStack gap={3} vAlign="center">
      <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers>
        {t("accounts.card.count", { ready: card.ready, total: card.total })}
      </Text>
      {trouble && <StateText state={trouble.state}>{trouble.text}</StateText>}
    </HStack>
  );
}

/** The checkboxes of a wide card: the header's speaks for every listed row, drawn or not. */
function useCardSelection(
  listed: string[],
  selected: ReadonlySet<string>,
  setSelected: CardsPage["setSelected"],
) {
  const header = headerState(listed, selected);
  const set = (ids: string[], isOn: boolean) => setSelected((now) => tick(now, ids, isOn));
  const selection = useTableSelection<DrawnItem>({
    getIsItemSelected: ({ id }) => selected.has(id),
    getIsItemSelectable: () => true,
    getRowLabel: ({ row, entry }) => (row ? row.name : entry.name),
    onSelectItem: ({ item, isSelected }) => set([item.id], isSelected),
    onSelectAll: ({ isAllSelected }) => set(listed, isAllSelected),
    getIsAllSelected: () => header === true,
    getIsIndeterminate: () => header === "indeterminate",
  });
  // Puts the checkbox column on the line of the card's mark. The column is made once: a new one would
  // draw every row again.
  const boxed = useMemo((): TablePlugin<DrawnItem> => {
    const [box] = selection.transformColumns!([]);
    const onTile = (content: ReactNode, place: "onTile" | "onTileHeader") => (
      <HStack hAlign="center" xstyle={columnStyles[place]}>
        {content}
      </HStack>
    );
    const column = {
      ...box,
      width: pixel(layout.columns.cardSelect),
      header: onTile(box.header, "onTileHeader"),
      renderCell: (item: DrawnItem) => onTile(box.renderCell?.(item), "onTile"),
    };
    return { transformColumns: ([, ...others]) => [column, ...others] };
  }, [selection]);
  // Without boxes the selection keeps its wrapper: the table is not drawn anew where the card
  // narrows, and the focused link stays. One object, as a new one would draw every row again.
  const unboxed = useMemo(
    () => ({ transformTableContext: selection.transformTableContext }),
    [selection],
  );
  return { selection, boxed, unboxed };
}

/** The selection as the checkboxes of a phone's rows read it. */
function useTicks(selected: ReadonlySet<string>, listed: string[]) {
  const [ticks] = useState(() => createTicks({ selected, listed }));
  useLayoutEffect(() => ticks.set({ selected, listed }));
  return ticks;
}

/**
 * "Show more" pressed by keyboard: the button moves down or leaves, so the name of the first row it
 * drew takes the focus. A pointer moves no focus. Returns the ref of the rows' box and the press.
 */
function useFocusMore(rows: DrawnItem[]) {
  const box = useRef<HTMLElement>(null);
  const before = useRef<ReadonlySet<string>>(null);
  useEffect(() => {
    const had = before.current;
    const first = had && rows.find((item) => !had.has(item.id));
    if (!first) return;
    before.current = null;
    const links = box.current?.querySelectorAll<HTMLElement>("a[data-row]") ?? [];
    // By comparison: an account's key holds a NUL, which no selector can name.
    [...links].find((link) => link.dataset.row === first.id)?.focus();
  }, [rows]);
  const press = (isKeyboard: boolean) => {
    if (isKeyboard) before.current = new Set(rows.map((item) => item.id));
  };
  return [box, press] as const;
}

function Rows({
  id,
  items,
  drawn,
  painted,
  selected,
  page,
  shape,
  name,
  locale,
}: Omit<Props, "card" | "isOpen"> & { id: string; name: string; locale: Locale }) {
  const { setSelected } = page;
  const listed = items.map((item) => item.id);
  const { selection, boxed, unboxed } = useCardSelection(listed, selected, setSelected);
  const ticks = useTicks(selected, listed);
  const [box, pressMore] = useFocusMore(painted);
  const rest = items.length - drawn.length;
  const hasAccounts = items.some(({ row }) => row);
  // They follow no tick: the checkboxes of a phone that selects several read the selection.
  const columns = useMemo(
    () => {
      const boxes = shape.isPicking ? { ticks, name, setSelected } : undefined;
      return columnsOf({ page, shape, hasOnlyKeys: !hasAccounts, boxes });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- locale changes what t() returns
    [page, shape, hasAccounts, ticks, name, setSelected, locale],
  );
  return (
    <VStack
      ref={box}
      paddingBlockStart={3}
      gap={2}
      onFocusCapture={(event) => {
        const link = event.target.closest("tr")?.querySelector<HTMLElement>("[data-row]");
        if (link) page.touch(id, link.dataset.row ?? "");
      }}
    >
      <Table<DrawnItem>
        data={painted}
        columns={columns}
        plugins={shape.isNarrow ? { selection: unboxed } : { selection, boxed }}
        idKey="id"
        rowCount={items.length}
        density={shape.isNarrow ? roles.table.density : "spacious"}
        dividers="rows"
        textOverflow="truncate"
        hasHover
      />
      {rest > 0 && (
        <Button
          label={
            nextOf(rest) < rest
              ? t("accounts.list.next", { next: nextOf(rest), rest })
              : t("accounts.list.more", { count: rest })
          }
          variant="ghost"
          onClick={(event) => {
            // A click that Enter or Space made has no count of pointer presses.
            pressMore(event.detail === 0);
            page.showMore(id);
          }}
        />
      )}
    </VStack>
  );
}

type Props = {
  card: ProviderCard;
  items: Item[];
  /** The ones of `items` that the card draws. */
  drawn: DrawnItem[];
  /** Those of `drawn` that stand already: on the first paint, the ones in view. */
  painted: DrawnItem[];
  selected: ReadonlySet<string>;
  page: CardsPage;
  shape: Shape;
  isOpen: boolean;
};

/** About how tall a wide card is with all of its drawn rows. */
export function heightOf({ items, drawn, isOpen }: Pick<Props, "items" | "drawn" | "isOpen">) {
  const { folded, open, row, button } = layout.cardHeights;
  if (!isOpen) return folded;
  return open + row * drawn.length + (items.length > drawn.length ? button : 0);
}

/** Drawn again only where one of its own properties changed: a press in one card leaves the others. */
export const ProviderSection = memo(function ProviderSection(props: Props) {
  const { card, isOpen, ...rows } = props;
  const { shape, page } = rows;
  const name = providerName(card.id);
  const { locale } = usePreferences();
  return (
    <CardFrame
      isNarrow={shape.isNarrow}
      // The browser would keep the heights of wide rows for the taller ones beside the details.
      height={shape.isNarrow || shape.isCompact ? undefined : heightOf(props)}
      role="group"
      aria-label={name}
    >
      <Collapsible
        isOpen={isOpen}
        onOpenChange={(open) =>
          page.setFolded((now) => {
            const next = new Set(now);
            if (open) next.delete(card.id);
            else next.add(card.id);
            return next;
          })
        }
        trigger={
          <CardHeading
            isNarrow={shape.isNarrow}
            mark={<Icon icon={providerIcon(card.id)} size="sm" />}
            name={<Text weight={roles.textWeight.emphasis}>{name}</Text>}
            summary={<Summary card={card} />}
          />
        }
      >
        <Rows id={card.id} name={name} locale={locale} {...rows} />
      </Collapsible>
    </CardFrame>
  );
});
