// The rules as a table: one row per rule (models, action in words, fields, edit and remove). A
// phone, or a place as narrow, keeps the model with one line under it, and both buttons.
import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { actionsColumn } from "../../components/actionsColumn.tsx";
import { DataTable } from "../../components/DataTable.tsx";
import { icons } from "../../components/icons.ts";
import { RowAction, RowActions } from "../../components/RowActions.tsx";
import { useWidth } from "../../components/useWidth.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { actionOf, type RuleRow } from "./rules.ts";
import { actionWord, fieldNames, modelNames } from "./words.ts";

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
    <RowAction
      ref={ref}
      label={t("payload.row.remove")}
      name={name}
      icon={icons.delete}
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
  /** In place of the table where there is no row. */
  empty: ReactNode;
  openKey: string | undefined;
  /** The key of the row whose Remove button should hold focus, if any. */
  focus: string | undefined;
  onOpen: (row: RuleRow) => void;
  onEdit: (row: RuleRow) => void;
  onRemove: (row: RuleRow) => void;
};

function columnsOf(isMobile: boolean, props: Props): TableColumn<RuleRow>[] {
  const model = (row: RuleRow) => (
    <ModelLink row={row} isOpen={row.key === props.openKey} onOpen={() => props.onOpen(row)} />
  );
  const actions = actionsColumn<RuleRow>((row) => {
    const name = modelNames(row.rule);
    return (
      <RowActions
        places={[
          <RowAction
            label={t("payload.row.edit")}
            name={name}
            icon={icons.edit}
            onClick={() => props.onEdit(row)}
          />,
          <RemoveButton
            name={name}
            focused={row.key === props.focus}
            onRemove={() => props.onRemove(row)}
          />,
        ]}
      />
    );
  }, layout.columns.ruleActions);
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
                fields: fieldNames(row.rule),
              })}
            </Text>
          </VStack>
        ),
      },
      actions,
    ];
  return [
    { key: "model", header: t("payload.col.model"), width: proportional(4), renderCell: model },
    {
      key: "action",
      header: t("payload.col.action"),
      width: proportional(3, { minWidth: layout.columns.words }),
      renderCell: (row) => <Text>{actionWord(actionOf(row.kind))}</Text>,
    },
    {
      key: "fields",
      header: t("payload.col.fields"),
      width: proportional(5),
      renderCell: (row) => <Text maxLines={1}>{fieldNames(row.rule)}</Text>,
    },
    actions,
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
  const isPhone = useAppShellMobile().isMobile;
  const [ref, width] = useWidth();
  const isMobile = isPhone || (width > 0 && width < layout.rulesNarrowBelow);
  useFocusBack(props.openKey);
  return (
    <VStack ref={ref}>
      <DataTable<RuleRow>
        rows={props.rows}
        loadingLabel={t("app.read.loading", { what: t("payload.page.what") })}
        empty={props.empty}
        columns={columnsOf(isMobile, props)}
        idKey="key"
        isTwoLines={isMobile}
      />
    </VStack>
  );
}
