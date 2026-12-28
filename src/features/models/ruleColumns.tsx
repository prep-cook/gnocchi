import { VStack } from "@astryxdesign/core/Layout";
import { proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { actionsColumn } from "../../components/actionsColumn.tsx";
import { icons } from "../../components/icons.ts";
import { RowAction } from "../../components/RowActions.tsx";
import { t } from "../../lib/i18n.ts";
import { providerCell } from "./modelColumns.tsx";
import type { RuleRow } from "./modelConfig.ts";
import { layout } from "../../themes/site/layout.ts";

type RuleItem = RuleRow & { group: string };

/** What the rule is asked for by: the alias, or the excluded pattern. */
const nameOf = (row: RuleRow) => (row.kind === "alias" ? (row.alias ?? "") : row.pattern);
const effectOf = (row: RuleRow) => (row.kind === "alias" ? row.pattern : t("models.rules.hidden"));

export function ruleColumns(
  isNarrow: boolean,
  onRemove: (row: RuleRow) => void,
  bind: (key: string) => (el: HTMLButtonElement | null) => void,
): TableColumn<RuleItem>[] {
  const remove = actionsColumn<RuleItem>((row) => (
    <RowAction
      ref={bind(row.key)}
      label={t("models.rules.remove")}
      name={nameOf(row)}
      icon={icons.delete}
      onClick={() => onRemove(row)}
    />
  ));
  const rule = { key: "rule", header: t("models.col.rule") };
  if (isNarrow)
    return [
      {
        ...rule,
        width: proportional(1),
        renderCell: (row) => (
          <VStack gap={1}>
            <Text maxLines={1}>{nameOf(row)}</Text>
            <Text type="supporting" color="secondary" maxLines={1}>
              {effectOf(row)}
            </Text>
          </VStack>
        ),
      },
      remove,
    ];
  return [
    {
      ...rule,
      width: proportional(3),
      renderCell: (row) => <Text maxLines={1}>{nameOf(row)}</Text>,
    },
    {
      key: "channel",
      header: t("models.col.family"),
      width: proportional(2, { minWidth: layout.columns.providerTight }),
      renderCell: providerCell,
    },
    {
      key: "target",
      header: t("models.col.target"),
      width: proportional(3),
      renderCell: (row) => <Text maxLines={1}>{effectOf(row)}</Text>,
    },
    remove,
  ];
}
