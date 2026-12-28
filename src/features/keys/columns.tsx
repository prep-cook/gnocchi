// The columns of the key table, as it is drawn at three widths.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Switch } from "@astryxdesign/core/Switch";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { useHashParams } from "../../app/useHashRoute.ts";
import { actionsColumn, switchColumn } from "../../components/actionsColumn.tsx";
import type { ClientKey } from "../../lib/api/clientKeys.ts";
import type { ClientKeyUsage } from "../../lib/api/keyLimit.ts";
import { keyName } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { expiryWords } from "../../lib/keyWords.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { Limit, Line, Quiet, State } from "./cells.tsx";
import { KeyActions, type Revealed } from "./KeyActions.tsx";
import { showFor } from "./shown.ts";
import type { KeySwitch } from "./useKeySwitch.ts";

const styles = stylex.create({
  // The name is what gives way.
  fixed: { flexShrink: 0 },
  // The name and the key under it take some of the cell's inset, so the row keeps its height.
  under: { marginBlock: "calc(-1 * var(--spacing-2))" },
  beside: (minWidth: string) => ({ minWidth }),
});

/** How the table is drawn at its width: a phone's rows, two lines a row, or whole. */
export type Shape = "narrow" | "tight" | "wide";

export type Asked = { resource: ClientKey; name: string };
/** An edit also gets the keys the table shows in full. */
export type Edited = Asked & { held: string[] };

export type Rows = {
  shape: Shape;
  reports: ReadonlyMap<string, ClientKeyUsage>;
  /** When the reports were read: what the days left count from. */
  now: number;
  keySwitch: KeySwitch;
  onEdit: (asked: Edited) => void;
  onRevoke: (asked: Asked) => void;
};

type Context = Rows & {
  isPhone: boolean;
  fullOf: (key: ClientKey) => string | undefined;
  show: (key: ClientKey, value?: Revealed) => void;
  held: () => string[];
  setUp: (key: ClientKey) => void;
};

/**
 * The masked key beside the name, or alone. A key shown in full is cut where its line ends, with all
 * of it in the tooltip: under the name, or beside it where the row's second line is its state.
 */
function KeyCell({
  resource,
  full,
  isNarrow,
}: {
  resource: ClientKey;
  full: string | undefined;
  isNarrow: boolean;
}) {
  const name = resource.description?.trim();
  const key = (
    <Text
      type={roles.textType.identifier}
      color={name ? "secondary" : undefined}
      maxLines={full ? 1 : 0}
    >
      {full ?? resource.masked_key}
    </Text>
  );
  if (!name) return key;
  const named = <Text maxLines={1}>{name}</Text>;
  if (full && !isNarrow)
    return (
      <VStack xstyle={styles.under}>
        {named}
        {key}
      </VStack>
    );
  return (
    <HStack gap={2} vAlign="center">
      {named}
      {full ? (
        <StackItem size="fill" xstyle={styles.beside(layout.shownKeyMin)}>
          {key}
        </StackItem>
      ) : (
        <HStack xstyle={styles.fixed}>{key}</HStack>
      )}
    </HStack>
  );
}

/** The key's name; a phone's row has its state and limit under it. */
function nameColumn({ shape, reports, fullOf }: Context): TableColumn<ClientKey> {
  return {
    key: "key",
    header: t("keys.table.key"),
    width: proportional(shape === "wide" ? 1.2 : 1, { minWidth: layout.columns.word }),
    renderCell: (resource) => {
      const isNarrow = shape === "narrow";
      const cell = <KeyCell resource={resource} full={fullOf(resource)} isNarrow={isNarrow} />;
      if (!isNarrow) return cell;
      return (
        <VStack gap={1}>
          {cell}
          <Line resource={resource} usage={reports.get(resource.id)} />
        </VStack>
      );
    },
  };
}

/** The state, the limit, and on a wide table when the key expires. */
function factColumns({ shape, reports, now }: Context): TableColumn<ClientKey>[] {
  const isWide = shape === "wide";
  const state: TableColumn<ClientKey> = {
    key: "state",
    header: t("keys.table.state"),
    width: proportional(1),
    renderCell: (resource) => {
      const cell = <State usage={reports.get(resource.id)} />;
      if (isWide) return cell;
      // Every row has this second line, so all rows have one height.
      return (
        <VStack gap={1} hAlign="start">
          {cell}
          <Quiet>{expiryWords(resource.spec["expires-at"], now)}</Quiet>
        </VStack>
      );
    },
  };
  const limit: TableColumn<ClientKey> = {
    key: "limit",
    header: t("keys.table.limit"),
    width: proportional(isWide ? 2.4 : 1.4),
    renderCell: (resource) => (
      <Limit resource={resource} usage={reports.get(resource.id)} isStacked={!isWide} />
    ),
  };
  if (!isWide) return [state, limit];
  const expiry: TableColumn<ClientKey> = {
    key: "expiry",
    header: t("keys.table.expiry"),
    width: pixel(layout.columns.expiry),
    renderCell: (resource) => <Text>{expiryWords(resource.spec["expires-at"], now)}</Text>,
  };
  return [state, limit, expiry];
}

/** The switch, then the actions: icons, or on a phone's row a menu. */
function controls(context: Context): TableColumn<ClientKey>[] {
  const { shape, isPhone, keySwitch, fullOf, show, held, setUp, onEdit, onRevoke } = context;
  const isNarrow = shape === "narrow";
  const toggle = (resource: ClientKey) => {
    const isToggling = keySwitch.toggling === resource.id;
    return (
      <Switch
        label={t("keys.row.enable", { key: keyName(resource) })}
        isLabelHidden
        size="sm"
        value={!resource.spec.disabled}
        isLoading={isToggling}
        isDisabled={keySwitch.busy && !isToggling}
        onChange={(on) => void keySwitch.toggle(resource, on)}
      />
    );
  };
  const actions = (resource: ClientKey) => {
    const asked = { resource, name: keyName(resource) };
    return (
      <KeyActions
        resource={resource}
        name={asked.name}
        isShown={fullOf(resource) !== undefined}
        isNarrow={isNarrow}
        onShow={(value) => show(resource, value)}
        onSetUp={() => setUp(resource)}
        onEdit={() => onEdit({ ...asked, held: held() })}
        onRevoke={() => onRevoke(asked)}
      />
    );
  };
  const menu = isPhone ? layout.columns.menuNarrow : layout.columns.menu;
  const width = isNarrow ? menu : layout.columns.keyActions;
  return [switchColumn(toggle, isPhone), actionsColumn(actions, width)];
}

/** The table's columns; keys stay masked until a row's menu shows one. */
export function useKeyColumns(rows: Rows): TableColumn<ClientKey>[] {
  const [, setParams] = useHashParams();
  const [shown, setShown] = useState<Record<string, Revealed | undefined>>({});
  const context: Context = {
    ...rows,
    isPhone: useMediaQuery(layout.phone),
    fullOf: (resource) =>
      shown[resource.id]?.rev === resource.rev ? shown[resource.id]?.key : undefined,
    show: (resource, value) => showFor(setShown, resource.id, value),
    held: () => Object.values(shown).flatMap((revealed) => (revealed ? [revealed.key] : [])),
    setUp: (resource) => setParams({ open: "use", key: resource.id }, "push"),
  };
  const facts = rows.shape === "narrow" ? [] : factColumns(context);
  return [nameColumn(context), ...facts, ...controls(context)];
}
