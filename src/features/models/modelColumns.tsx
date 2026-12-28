import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { Beside } from "../../components/Beside.tsx";
import { actionsColumn } from "../../components/actionsColumn.tsx";
import { icons } from "../../components/icons.ts";
import { BoneLine } from "../../components/LineSkeleton.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { RowAction, RowActions } from "../../components/RowActions.tsx";
import { StateText } from "../../components/Titled.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { hasAccountRules, isChannel, stateOf, type Channel, type ModelRow } from "./modelConfig.ts";
import { priceWords } from "./prices.ts";
import { reasonOf } from "./words.ts";

type ModelItem = ModelRow & { group: string };

const styles = stylex.create({
  // The price is never cut; what is said of it gives way.
  mark: { flexShrink: 1, minWidth: 0 },
  price: { flexShrink: 0 },
});

export type ModelActions = {
  onOpen: (row: ModelRow) => void;
  onCopy: (id: string) => void;
  onPrice: (row: ModelRow) => void;
  onAlias: (row: ModelRow) => void;
  onExclude: (row: ModelRow) => void;
  onAllow: (row: ModelRow) => void;
  canExclude: (channel: Channel) => boolean;
};

/** A provider with its mark, as both tables write it; a group goes by its own name. */
export const providerCell = (row: { channel: string; groupName?: string }) => (
  <HStack gap={2} vAlign="center">
    <Icon icon={providerIcon(row.channel)} size="sm" />
    <Text maxLines={1}>{row.groupName ?? label(row.channel)}</Text>
  </HStack>
);

/** The model ID as the link that opens its details. */
function ModelLink({
  row,
  isOpen,
  onOpen,
}: {
  row: ModelRow;
  isOpen: boolean;
  onOpen: () => void;
}) {
  const open = (event: MouseEvent) => {
    // A new tab or window is the browser's to open.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    onOpen();
  };
  return (
    <Link
      href={`#models?model=${encodeURIComponent(row.key)}`}
      color="primary"
      maxLines={1}
      data-model={row.key}
      aria-current={isOpen ? true : undefined}
      onClick={open}
    >
      {row.id}
    </Link>
  );
}

/** When the details close and take focus with them, focus goes back to the model's link. */
export function useFocusBack(openKey: string | undefined) {
  const opened = useRef(openKey);
  useEffect(() => {
    const was = opened.current;
    opened.current = openKey;
    if (!was || openKey) return;
    requestAnimationFrame(() => {
      // Only focus that the closing panel dropped; a move made on purpose stays.
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`a[data-model="${CSS.escape(was)}"]`)?.focus();
    });
  }, [openKey]);
}

function actionsOf(row: ModelRow, actions: ModelActions) {
  const copy = {
    label: t("models.row.copyId"),
    icon: "copy" as const,
    onClick: () => actions.onCopy(row.id),
  };
  const price = {
    label: t("models.row.setPrice"),
    icon: icons.cost,
    onClick: () => actions.onPrice(row),
  };
  // Aliases and exclusions are rules of the families; a group sets its own list.
  const { channel } = row;
  if (!isChannel(channel)) return { copy, price };
  const canExclude = actions.canExclude(channel) && (!row.excludedBy || row.isPartial);
  return {
    copy,
    price,
    alias: hasAccountRules(channel)
      ? { label: t("models.row.addAlias"), icon: icons.add, onClick: () => actions.onAlias(row) }
      : undefined,
    allow: row.excludedBy
      ? { label: t("models.row.allow"), icon: icons.ready, onClick: () => actions.onAllow(row) }
      : undefined,
    exclude: canExclude
      ? { label: t("models.row.exclude"), icon: icons.off, onClick: () => actions.onExclude(row) }
      : undefined,
  };
}

type Bind = (key: string) => (el: HTMLButtonElement | null) => void;

/** The row's actions in the open; `bind` takes the button that allows or excludes, or the copy. */
function ModelButtons({
  row,
  actions,
  bind,
}: {
  row: ModelRow;
  actions: ModelActions;
  bind: Bind;
}) {
  const { copy, price, alias, allow, exclude } = actionsOf(row, actions);
  const writer = exclude ?? allow;
  const place = (action: typeof copy | typeof alias | undefined, ref?: ReturnType<Bind>) =>
    action && <RowAction {...action} name={row.id} ref={ref} />;
  return (
    <RowActions
      places={[
        // Only a model that is partly excluded has both.
        place(allow, exclude ? undefined : bind(row.key)),
        place(copy, writer ? undefined : bind(row.key)),
        place(price),
        place(alias),
        place(exclude, bind(row.key)),
      ]}
    />
  );
}

function menuItems(row: ModelRow, actions: ModelActions): DropdownMenuOption[] {
  const { copy, price, alias, allow, exclude } = actionsOf(row, actions);
  const first = alias ? [copy, price, alias] : [copy, price];
  const rest = [allow, exclude].filter((action) => action !== undefined);
  return rest.length ? [...first, { type: "divider" }, ...rest] : first;
}

/** A model's name with the other ones that name it. */
function withOthers(row: ModelRow, name: ReactNode) {
  const others = [row.upstream, ...row.aliases].filter(Boolean).join(", ");
  if (!others) return name;
  return (
    <Beside name={name}>
      <Text type="supporting" color="secondary" maxLines={1}>
        {others}
      </Text>
    </Beside>
  );
}

/** The price under a name, after `reason` where something stops the model. */
function PriceLine({ row, reason }: { row: ModelRow; reason?: string }) {
  const words = row.prices && priceWords(row.prices);
  const line = [reason, words?.amount, words?.mark].filter(Boolean).join(" · ");
  if (reason)
    return (
      <StateText state={stateOf(row)} isOneLine>
        {line}
      </StateText>
    );
  return (
    <Text type="supporting" color="secondary" hasTabularNumbers maxLines={1}>
      {row.prices ? line || "—" : <BoneLine />}
    </Text>
  );
}

/** Input and output, which end on one line in every row; what is said of them stands before. */
function PriceCell({ prices }: { prices: ModelRow["prices"] }) {
  if (!prices)
    return (
      <Text>
        <BoneLine />
      </Text>
    );
  const words = priceWords(prices);
  const isPriced = prices.some(({ price }) => price);
  return (
    <HStack gap={2} hAlign="end" vAlign="center">
      {words?.mark && (
        <StackItem xstyle={styles.mark}>
          <Text type="supporting" color="secondary" maxLines={1}>
            {words.mark}
          </Text>
        </StackItem>
      )}
      <StackItem xstyle={styles.price}>
        <Text hasTabularNumbers color={isPriced ? "primary" : "secondary"}>
          {words?.amount ?? "—"}
        </Text>
      </StackItem>
    </HStack>
  );
}

/** The price column's name, with what its two numbers are in a tooltip and its name. */
const priceHeader = () => (
  <>
    <Tooltip content={t("models.price.columnHint")} hasHoverIndication={false}>
      {t("models.col.prices")}
    </Tooltip>
    <VisuallyHidden>{t("models.price.columnHint")}</VisuallyHidden>
  </>
);

/** How the table is drawn: a phone's rows, or columns that share the width of its place. */
export type Shape = { isNarrow: boolean; isPhone: boolean; width: number };

/**
 * The name takes the room up to `modelsTightBelow`. Beyond it the price is filled first, then the
 * provider, then name and provider share, so that no column gets narrower in a wider place.
 */
function widthsAt(width: number) {
  const { modelName, modelNameWhole, providerTight, price, priceTight } = layout.columns;
  const more = width - layout.modelsTightBelow;
  if (more < 0)
    return {
      name: proportional(1, { minWidth: modelName }),
      provider: pixel(providerTight),
      price: pixel(priceTight),
    };
  return {
    // A least width would not do: the Table widens for it instead of taking from the others.
    name: width < layout.modelsSharedFrom ? pixel(modelNameWhole) : proportional(3),
    provider: proportional(2),
    price: pixel(Math.min(price, priceTight + more)),
  };
}

export function modelColumns(
  { isNarrow, isPhone, width }: Shape,
  openKey: string | undefined,
  actions: ModelActions,
  bind: (key: string) => (el: HTMLButtonElement | null) => void,
): TableColumn<ModelItem>[] {
  const name = (row: ModelItem) => (
    <ModelLink row={row} isOpen={row.key === openKey} onOpen={() => actions.onOpen(row)} />
  );
  // The group already says that a model works; its other names stand beside its own. What stops a
  // model is written in their place, or on a phone before the price under the name.
  const nameCell = (row: ModelItem) => {
    const isReady = stateOf(row) === "ready";
    if (isNarrow)
      return (
        <VStack gap={1}>
          {isReady ? withOthers(row, name(row)) : name(row)}
          <PriceLine row={row} reason={isReady ? undefined : reasonOf(row)} />
        </VStack>
      );
    if (isReady) return withOthers(row, name(row));
    return (
      <Beside name={name(row)}>
        <StateText state={stateOf(row)} isOneLine>
          {reasonOf(row)}
        </StateText>
      </Beside>
    );
  };
  const last = actionsColumn<ModelItem>(
    (row) =>
      isNarrow ? (
        <ActionMenu
          ref={bind(row.key)}
          label={t("models.row.menu", { model: row.id })}
          size="sm"
          items={menuItems(row, actions)}
        />
      ) : (
        <ModelButtons row={row} actions={actions} bind={bind} />
      ),
    isNarrow ? layout.columns.menu : layout.columns.modelActions,
  );
  const model = { key: "id", header: t("models.col.model") };
  // A phone has no column for the provider, and two providers can serve the same model.
  const markedCell = (row: ModelItem) => (
    <HStack gap={2} vAlign="center" width="100%">
      <Icon
        icon={providerIcon(row.channel)}
        size="sm"
        label={row.groupName ?? label(row.channel)}
      />
      <StackItem size="fill">{nameCell(row)}</StackItem>
    </HStack>
  );
  if (isNarrow) {
    const renderCell = isPhone ? markedCell : nameCell;
    return [{ ...model, width: proportional(1), renderCell }, last];
  }
  const widths = widthsAt(width);
  return [
    { ...model, width: widths.name, renderCell: nameCell },
    {
      key: "channel",
      header: t("models.col.family"),
      width: widths.provider,
      renderCell: providerCell,
    },
    {
      key: "prices",
      header: priceHeader(),
      width: widths.price,
      align: "end",
      renderCell: (row) => <PriceCell prices={row.prices} />,
    },
    last,
  ];
}
