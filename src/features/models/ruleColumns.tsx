import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { VStack } from "@astryxdesign/core/Layout";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { icons } from "../../components/icons.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { providerCell } from "./modelColumns.tsx";
import type { RuleRow } from "./modelConfig.ts";

type RuleItem = RuleRow & { group: string };

/** What the rule is asked for by: the alias, or the excluded pattern. */
const nameOf = (row: RuleRow) => (row.kind === "alias" ? (row.alias ?? "") : row.pattern);
const effectOf = (row: RuleRow) => (row.kind === "alias" ? row.pattern : t("models.rules.hidden"));

export function ruleColumns(
  isNarrow: boolean,
  onRemove: (row: RuleRow) => void,
  bind: (key: string) => (el: HTMLButtonElement | null) => void,
): TableColumn<RuleItem>[] {
  const remove: TableColumn<RuleItem> = {
    key: "actions",
    header: <VisuallyHidden>{t("models.col.actions")}</VisuallyHidden>,
    width: pixel(layout.columns.menu),
    renderCell: (row) => (
      <IconButton
        ref={bind(row.key)}
        label={t("models.rules.removeNamed", { rule: nameOf(row) })}
        variant="ghost"
        size="sm"
        icon={<Icon icon={icons.delete} size="sm" />}
        onClick={() => onRemove(row)}
      />
    ),
  };
  const rule = { key: "rule", header: t("models.col.rule") };
  if (isNarrow)
    return [
      {
        ...rule,
        width: proportional(1),
        renderCell: (row) => (
          <VStack gap={1}>
            <Text>{nameOf(row)}</Text>
            <Text type="supporting" color="secondary">
              {effectOf(row)}
            </Text>
          </VStack>
        ),
      },
      remove,
    ];
  return [
    { ...rule, width: proportional(2), renderCell: (row) => <Text>{nameOf(row)}</Text> },
    {
      key: "channel",
      header: t("models.col.family"),
      width: proportional(1),
      renderCell: providerCell,
    },
    {
      key: "target",
      header: t("models.col.target"),
      width: proportional(2),
      renderCell: (row) => <Text>{effectOf(row)}</Text>,
    },
    remove,
  ];
}
