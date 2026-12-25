// The rules as a table: one row per rule (models, action in words, fields, remove). A
// phone keeps the model with one line under it, and Remove.
import { useEffect, useRef, type MouseEvent } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { pixel, proportional, Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { actionOf, fieldsOf, type RuleRow } from "./rules.ts";
import { actionWord, joined, modelNames } from "./words.ts";

/** Takes focus when `focused` turns true: the row that moved up into a removed rule's place. */
function RemoveButton({
  name,
  focused,
  onRemove,
}: {
  name: string;
  focused: boolean;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focused) ref.current?.focus();
  }, [focused]);
  return (
    <IconButton
      ref={ref}
      label={name}
      tooltip={t("payload.row.remove")}
      variant={roles.rowAction.variant}
      size={roles.rowAction.size}
      icon={<Icon icon={icons.delete} size="sm" />}
      onClick={onRemove}
    />
  );
}

/** The model as the link that opens the rule. */
function ModelLink({ row, isOpen, onOpen }: { row: RuleRow; isOpen: boolean; onOpen: () => void }) {
  const open = (event: MouseEvent) => {
    // A new tab or window is the browser's to open.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    onOpen();
  };
  return (
    <Link
      href={`#models?view=payload&rule=${encodeURIComponent(row.key)}`}
      color="primary"
      data-rule={row.key}
      aria-current={isOpen ? true : undefined}
      onClick={open}
    >
      {modelNames(row.rule)}
    </Link>
  );
}

type Props = {
  /** Undefined while the config loads. */
  rows: RuleRow[] | undefined;
  openKey: string | undefined;
  /** The key of the row whose Remove button should hold focus, if any. */
  focus: string | undefined;
  onOpen: (row: RuleRow) => void;
  onRemove: (row: RuleRow) => void;
};

function columnsOf(isMobile: boolean, props: Props): TableColumn<RuleRow>[] {
  const model = (row: RuleRow) => (
    <ModelLink row={row} isOpen={row.key === props.openKey} onOpen={() => props.onOpen(row)} />
  );
  const fields = (row: RuleRow) => joined(fieldsOf(row.rule));
  const remove: TableColumn<RuleRow> = {
    key: "actions",
    header: <VisuallyHidden>{t("payload.col.actions")}</VisuallyHidden>,
    width: pixel(layout.columns.menu),
    renderCell: (row) => (
      <RemoveButton
        name={t("payload.row.removeOf", { model: modelNames(row.rule) })}
        focused={row.key === props.focus}
        onRemove={() => props.onRemove(row)}
      />
    ),
  };
  if (isMobile)
    return [
      {
        key: "model",
        header: t("payload.col.rule"),
        width: proportional(1),
        renderCell: (row) => (
          <VStack gap={1}>
            {model(row)}
            <Text type={roles.textType.supporting} color="secondary" maxLines={1}>
              {t("payload.row.summary", {
                action: actionWord(actionOf(row.kind)),
                fields: fields(row),
              })}
            </Text>
          </VStack>
        ),
      },
      remove,
    ];
  return [
    { key: "model", header: t("payload.col.model"), width: proportional(2), renderCell: model },
    {
      key: "action",
      header: t("payload.col.action"),
      width: proportional(1),
      renderCell: (row) => <Text>{actionWord(actionOf(row.kind))}</Text>,
    },
    {
      key: "fields",
      header: t("payload.col.fields"),
      width: proportional(3),
      renderCell: (row) => <Text>{fields(row)}</Text>,
    },
    remove,
  ];
}

/** When the details close and take focus with them, focus goes back to the rule's link. */
function useFocusBack(openKey: string | undefined) {
  const opened = useRef(openKey);
  useEffect(() => {
    const was = opened.current;
    opened.current = openKey;
    if (!was || openKey) return;
    requestAnimationFrame(() => {
      // Only focus that the closing panel dropped; a move made on purpose stays.
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`a[data-rule="${CSS.escape(was)}"]`)?.focus();
    });
  }, [openKey]);
}

export function RuleTable(props: Props) {
  const isMobile = useAppShellMobile().isMobile;
  useFocusBack(props.openKey);
  const columns = columnsOf(isMobile, props);
  if (!props.rows)
    return (
      <LoadingTable
        label={t("app.read.loading", { what: t("payload.page.what") })}
        columns={columns}
        lines={isMobile ? 2 : 1}
      />
    );
  return (
    <Table<RuleRow>
      data={props.rows}
      columns={columns}
      idKey="key"
      density={roles.table.density}
      dividers="rows"
      textOverflow="truncate"
      hasHover
    />
  );
}
