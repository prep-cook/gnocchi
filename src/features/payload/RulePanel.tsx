// The open rule in the details panel: what it does, to which protocol, and its content as JSON.
import { Button } from "@astryxdesign/core/Button";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { actionOf, type RuleRow } from "./rules.ts";
import { actionWord, effectOf, fieldNames, modelNames, protocolsOf } from "./words.ts";

export function RulePanel({
  row,
  onRemove,
  onClose,
}: {
  row: RuleRow;
  onRemove: () => void;
  onClose: () => void;
}) {
  const action = actionOf(row.kind);
  const { models, params } = row.rule;
  return (
    <Details
      title={modelNames(row.rule)}
      state={
        <Text type={roles.textType.supporting} color="secondary">
          {actionWord(action)}
        </Text>
      }
      note={effectOf(action)}
      actions={
        <Button
          label={t("payload.row.remove")}
          icon={<Icon icon={icons.delete} size="sm" />}
          onClick={onRemove}
        />
      }
      facts={models?.length ? [[t("payload.add.protocol"), protocolsOf(models)]] : undefined}
      record={
        params ? (
          <CodeBlock
            title={t("payload.panel.content")}
            code={JSON.stringify(params, null, 2)}
            language="json"
            width="100%"
            size="sm"
            isWrapped
            hasLanguageLabel={false}
          />
        ) : (
          <Text color="secondary">{fieldNames(row.rule)}</Text>
        )
      }
      onClose={onClose}
    />
  );
}
