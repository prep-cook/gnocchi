// One provider's card: a heading that folds it, then its accounts and key groups in one table.
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { colorVars, radiusVars } from "@astryxdesign/core/theme/tokens.stylex";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Section } from "@astryxdesign/core/Section";
import {
  pixel,
  Table,
  useTableSelection,
  type TableColumn,
  type TablePlugin,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { providerName } from "../../../components/keyFamilies.ts";
import { providerIcon } from "../../../components/ProviderIcon.tsx";
import { StateText, type State } from "../../../components/Titled.tsx";
import { useTouched } from "../../../components/useTouched.ts";
import {
  drawnOf,
  headerState,
  limitOf,
  nextOf,
  tick,
  type Item,
  type ProviderCard,
} from "../../../features/accounts";
import type { Row } from "../../../lib/accountRows.ts";
import { t } from "../../../lib/i18n.ts";
import { layout } from "../../../themes/site/layout.ts";
import { roles } from "../../../themes/site/roles.ts";
import type { Shape } from "./cells.tsx";
import { columnsOf, styles as columnStyles } from "./columns.tsx";
import type { AccountsState } from "./useAccountsPage.ts";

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
});

export const CardFrame = ({
  isNarrow,
  children,
  ...props
}: {
  isNarrow: boolean;
  children: ReactNode;
} & Pick<ComponentProps<typeof Card>, "ref" | "role" | "aria-label">) => (
  <Card padding={0} variant={isNarrow ? "transparent" : "default"} {...props}>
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

/** The checkboxes of a wide card: the header's speaks for every listed account, drawn or not. */
function useCardSelection(listed: Row[], page: AccountsState) {
  const { selected, setSelected } = page.selection;
  const header = headerState(listed, selected);
  const set = (rows: Row[], isOn: boolean) => setSelected((now) => tick(now, rows, isOn));
  const selection = useTableSelection<Item>({
    getIsItemSelected: ({ row }) => !!row && selected.has(row.key),
    getIsItemSelectable: ({ row }) => !!row,
    getRowLabel: ({ row }) => row?.name ?? "",
    onSelectItem: ({ item, isSelected }) => item.row && set([item.row], isSelected),
    onSelectAll: ({ isAllSelected }) => set(listed, isAllSelected),
    getIsAllSelected: () => header === true,
    getIsIndeterminate: () => header === "indeterminate",
  });
  // Puts the checkbox column on the line of the card's mark.
  const onTile = (box: ReactNode) => (
    <HStack hAlign="center" xstyle={columnStyles.onTile}>
      {box}
    </HStack>
  );
  const boxed: TablePlugin<Item> = {
    transformColumns: ([first, ...others]) => {
      const cell = first?.renderCell;
      if (!first || !cell) return others;
      const column: TableColumn<Item> = {
        ...first,
        width: pixel(layout.columns.cardSelect),
        header: onTile(first.header),
        renderCell: (item: Item) => onTile(cell(item)),
      };
      return [column, ...others];
    },
  };
  return { selection, boxed };
}

/** The rows drawn: the first ones, more by the button, and the open and focused rows. */
function useDrawn(items: Item[], page: AccountsState) {
  const [presses, setPresses] = useState(0);
  const openId = items.find((item) => item.open === page.openId)?.id ?? "";
  const [touched, setTouched] = useTouched(openId);
  const drawn = drawnOf(items, limitOf(presses), [openId, touched]);
  return {
    drawn,
    rest: items.length - drawn.length,
    showMore: () => setPresses(presses + 1),
    setTouched,
  };
}

function Rows({
  items,
  page,
  shape,
  name,
}: Omit<Props, "card" | "isOpen" | "onOpenChange"> & { name: string }) {
  const listed = items.flatMap((item) => (item.row ? [item.row] : []));
  const { selection, boxed } = useCardSelection(listed, page);
  const { drawn, rest, showMore, setTouched } = useDrawn(items, page);
  const hasBoxes = !shape.isNarrow && listed.length > 0;
  return (
    <VStack
      paddingBlockStart={3}
      gap={2}
      onFocusCapture={(event) => {
        const link = event.target.closest("tr")?.querySelector<HTMLElement>("[data-row]");
        if (link) setTouched(link.dataset.row ?? "");
      }}
    >
      <Table<Item>
        data={drawn}
        columns={columnsOf({ page, shape, listed, name })}
        plugins={hasBoxes ? { selection, boxed } : undefined}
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
          onClick={showMore}
        />
      )}
    </VStack>
  );
}

type Props = {
  card: ProviderCard;
  items: Item[];
  page: AccountsState;
  shape: Shape;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

export function ProviderSection({ card, isOpen, onOpenChange, ...rows }: Props) {
  const { page, shape } = rows;
  const name = providerName(card.id);
  const ref = useRef<HTMLDivElement>(null);
  const isTarget = page.target === card.id;
  useEffect(() => {
    if (!isTarget) return;
    // The card has its rows one frame after it unfolds.
    const frame = requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [isTarget]);
  return (
    <CardFrame isNarrow={shape.isNarrow} ref={ref} role="group" aria-label={name}>
      <Collapsible
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        trigger={
          <CardHeading
            isNarrow={shape.isNarrow}
            mark={<Icon icon={providerIcon(card.id)} size="sm" />}
            name={<Text weight={roles.textWeight.emphasis}>{name}</Text>}
            summary={<Summary card={card} />}
          />
        }
      >
        <Rows name={name} {...rows} />
      </Collapsible>
    </CardFrame>
  );
}
