import { useEffect, useRef, type MouseEvent } from "react";
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { icons } from "../../components/icons.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { StateText } from "../../components/Titled.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { stateOf, type ModelRow } from "./modelConfig.ts";
import { reasonOf } from "./words.ts";

type ModelItem = ModelRow & { group: string };

export type ModelActions = {
  onOpen: (row: ModelRow) => void;
  onCopy: (id: string) => void;
  onAlias: (row: ModelRow) => void;
  onExclude: (row: ModelRow) => void;
  onAllow: (row: ModelRow) => void;
};

/** A provider with its mark, as both tables write it. */
export const providerCell = (row: { channel: string }) => (
  <HStack gap={2} vAlign="center">
    <Icon icon={providerIcon(row.channel)} size="sm" />
    <Text>{label(row.channel)}</Text>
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

function menuItems(row: ModelRow, actions: ModelActions): DropdownMenuOption[] {
  return [
    { label: t("models.row.copyId"), icon: "copy", onClick: () => actions.onCopy(row.id) },
    { label: t("models.row.addAlias"), icon: icons.add, onClick: () => actions.onAlias(row) },
    { type: "divider" },
    ...(row.excludedBy
      ? [{ label: t("models.row.allow"), icon: icons.ready, onClick: () => actions.onAllow(row) }]
      : []),
    ...(!row.excludedBy || row.isPartial
      ? [{ label: t("models.row.exclude"), icon: icons.off, onClick: () => actions.onExclude(row) }]
      : []),
  ];
}

export function modelColumns(
  isNarrow: boolean,
  openKey: string | undefined,
  actions: ModelActions,
  bind: (key: string) => (el: HTMLButtonElement | null) => void,
): TableColumn<ModelItem>[] {
  const name = (row: ModelItem) => (
    <ModelLink row={row} isOpen={row.key === openKey} onOpen={() => actions.onOpen(row)} />
  );
  // The group already says that a model works; only what stops one is written out.
  const reason = (row: ModelItem) =>
    stateOf(row) !== "ready" && <StateText state={stateOf(row)}>{reasonOf(row)}</StateText>;
  const menu: TableColumn<ModelItem> = {
    key: "actions",
    header: <VisuallyHidden>{t("models.col.actions")}</VisuallyHidden>,
    width: pixel(layout.columns.menu),
    renderCell: (row) => (
      <MoreMenu
        ref={bind(row.key)}
        label={t("models.row.menu", { model: row.id })}
        size="sm"
        alignment="end"
        items={menuItems(row, actions)}
      />
    ),
  };
  const model = { key: "id", header: t("models.col.model") };
  if (isNarrow)
    return [
      {
        ...model,
        width: proportional(1),
        renderCell: (row) => (
          <VStack gap={1}>
            {name(row)}
            {reason(row)}
          </VStack>
        ),
      },
      menu,
    ];
  return [
    { ...model, width: proportional(2), renderCell: name },
    {
      key: "channel",
      header: t("models.col.family"),
      width: proportional(1),
      renderCell: providerCell,
    },
    {
      key: "aliases",
      header: t("models.col.aliases"),
      width: proportional(1),
      renderCell: (row) => <Text>{row.aliases.join(", ")}</Text>,
    },
    { key: "reason", header: t("models.col.reason"), width: proportional(1), renderCell: reason },
    menu,
  ];
}
