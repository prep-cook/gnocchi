// The columns of the key table, as it is drawn at three widths.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Switch } from "@astryxdesign/core/Switch";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { useHashParams } from "../../app/useHashRoute.ts";
import type { ClientKey, ClientKeyUsage } from "../../lib/api/clientKeys.ts";
import { keyName } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { expiryWords } from "../../lib/keyWords.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { Limit, Line, Quiet, State } from "./cells.tsx";
import { KeyActions, type Revealed, type Shape } from "./KeyActions.tsx";
import { showFor } from "./shown.ts";
import type { KeySwitch } from "./useKeySwitch.ts";

const styles = stylex.create({
  // The name is what gives way.
  fixed: { flexShrink: 0 },
});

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
  fullOf: (key: ClientKey) => string | undefined;
  show: (key: ClientKey, value?: Revealed) => void;
  held: () => string[];
  setUp: (key: ClientKey) => void;
};

/** The masked key beside the name, or alone; a key shown in full stands under the name. */
function KeyCell({ resource, full }: { resource: ClientKey; full: string | undefined }) {
  const name = resource.description?.trim();
  const key = (
    <Text
      type={roles.textType.identifier}
      color={name ? "secondary" : undefined}
      wordBreak={full ? "break-word" : undefined}
    >
      {full ?? resource.masked_key}
    </Text>
  );
  if (!name) return key;
  const named = <Text maxLines={1}>{name}</Text>;
  return full ? (
    <VStack gap={1}>
      {named}
      {key}
    </VStack>
  ) : (
    <HStack gap={2} vAlign="center">
      {named}
      <HStack xstyle={styles.fixed}>{key}</HStack>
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
      const cell = <KeyCell resource={resource} full={fullOf(resource)} />;
      if (shape !== "narrow") return cell;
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

const actionWidths: Record<Shape, number> = {
  wide: layout.columns.actions,
  tight: layout.columns.actionsIcons,
  narrow: layout.columns.actionsNarrow,
};

function actionColumn(context: Context): TableColumn<ClientKey> {
  const { shape, keySwitch, fullOf, show, held, setUp, onEdit, onRevoke } = context;
  return {
    key: "actions",
    header: <VisuallyHidden>{t("keys.table.actions")}</VisuallyHidden>,
    width: pixel(actionWidths[shape]),
    align: "end",
    renderCell: (resource) => {
      const asked = { resource, name: keyName(resource) };
      const isToggling = keySwitch.toggling === resource.id;
      return (
        <KeyActions
          resource={resource}
          name={asked.name}
          isShown={fullOf(resource) !== undefined}
          shape={shape}
          toggle={
            <Switch
              label={t("keys.row.enable", { key: asked.name })}
              isLabelHidden
              size="sm"
              value={!resource.spec.disabled}
              isLoading={isToggling}
              isDisabled={keySwitch.busy && !isToggling}
              onChange={(on) => void keySwitch.toggle(resource, on)}
            />
          }
          onShow={(value) => show(resource, value)}
          onSetUp={() => setUp(resource)}
          onEdit={() => onEdit({ ...asked, held: held() })}
          onRevoke={() => onRevoke(asked)}
        />
      );
    },
  };
}

/** The table's columns; keys stay masked until a row's menu shows one. */
export function useKeyColumns(rows: Rows): TableColumn<ClientKey>[] {
  const [, setParams] = useHashParams();
  const [shown, setShown] = useState<Record<string, Revealed | undefined>>({});
  const context: Context = {
    ...rows,
    fullOf: (resource) =>
      shown[resource.id]?.rev === resource.rev ? shown[resource.id]?.key : undefined,
    show: (resource, value) => showFor(setShown, resource.id, value),
    held: () => Object.values(shown).flatMap((revealed) => (revealed ? [revealed.key] : [])),
    setUp: (resource) => setParams({ open: "use", key: resource.id }, "push"),
  };
  const facts = rows.shape === "narrow" ? [] : factColumns(context);
  return [nameColumn(context), ...facts, actionColumn(context)];
}
