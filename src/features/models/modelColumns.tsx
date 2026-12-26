import { useEffect, useRef, type MouseEvent } from "react";
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { Beside } from "../../components/Beside.tsx";
import { actionsColumn } from "../../components/actionsColumn.tsx";
import { icons } from "../../components/icons.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { RowAction, RowActions } from "../../components/RowActions.tsx";
import { StateText } from "../../components/Titled.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { hasAccountRules, isChannel, stateOf, type Channel, type ModelRow } from "./modelConfig.ts";
import { reasonOf } from "./words.ts";

type ModelItem = ModelRow & { group: string };

export type ModelActions = {
  onOpen: (row: ModelRow) => void;
  onCopy: (id: string) => void;
  onAlias: (row: ModelRow) => void;
  onExclude: (row: ModelRow) => void;
  onAllow: (row: ModelRow) => void;
  canExclude: (channel: Channel) => boolean;
};

/** A provider with its mark, as both tables write it; a group goes by its own name. */
export const providerCell = (row: { channel: string; groupName?: string }) => (
  <HStack gap={2} vAlign="center">
    <Icon icon={providerIcon(row.channel)} size="sm" />
    <Text>{row.groupName ?? label(row.channel)}</Text>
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
  // Aliases and exclusions are rules of the families; a group sets its own list.
  const { channel } = row;
  if (!isChannel(channel)) return { copy };
  const canExclude = actions.canExclude(channel) && (!row.excludedBy || row.isPartial);
  return {
    copy,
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
  const { copy, alias, allow, exclude } = actionsOf(row, actions);
  const writer = exclude ?? allow;
  const place = (action: typeof copy | typeof alias | undefined, ref?: ReturnType<Bind>) =>
    action && <RowAction {...action} name={row.id} ref={ref} />;
  return (
    <RowActions
      places={[
        // Only a model that is partly excluded has both.
        place(allow, exclude ? undefined : bind(row.key)),
        place(copy, writer ? undefined : bind(row.key)),
        place(alias),
        place(exclude, bind(row.key)),
      ]}
    />
  );
}

function menuItems(row: ModelRow, actions: ModelActions): DropdownMenuOption[] {
  const { copy, alias, allow, exclude } = actionsOf(row, actions);
  const first = alias ? [copy, alias] : [copy];
  const rest = [allow, exclude].filter((action) => action !== undefined);
  return rest.length ? [...first, { type: "divider" }, ...rest] : first;
}

export function modelColumns(
  isNarrow: boolean,
  isPhone: boolean,
  openKey: string | undefined,
  actions: ModelActions,
  bind: (key: string) => (el: HTMLButtonElement | null) => void,
): TableColumn<ModelItem>[] {
  const name = (row: ModelItem) => (
    <ModelLink row={row} isOpen={row.key === openKey} onOpen={() => actions.onOpen(row)} />
  );
  // The group already says that a model works; its other names stand beside its own. What stops a
  // model is written in their place, under the name on a phone.
  const nameCell = (row: ModelItem) => {
    if (stateOf(row) === "ready") {
      const others = [row.upstream, ...row.aliases].filter(Boolean).join(", ");
      if (!others) return name(row);
      return (
        <Beside name={name(row)}>
          <Text type="supporting" color="secondary" maxLines={1}>
            {others}
          </Text>
        </Beside>
      );
    }
    const reason = (
      <StateText state={stateOf(row)} isOneLine={!isNarrow}>
        {reasonOf(row)}
      </StateText>
    );
    if (!isNarrow) return <Beside name={name(row)}>{reason}</Beside>;
    return (
      <VStack gap={1}>
        {name(row)}
        {reason}
      </VStack>
    );
  };
  const last = actionsColumn<ModelItem>(
    t("models.col.actions"),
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
  return [
    { ...model, width: proportional(2), renderCell: nameCell },
    {
      key: "channel",
      header: t("models.col.family"),
      width: proportional(1),
      renderCell: providerCell,
    },
    last,
  ];
}
