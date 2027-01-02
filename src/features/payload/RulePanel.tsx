// The open rule in the details panel: what it does, to which protocol, and its content as JSON.
import { Button } from "@astryxdesign/core/Button";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { actionOf, type RuleRow } from "./rules.ts";
import { actionWord, effectOf, fieldNames, modelNames, protocolsOf } from "./words.ts";

export function RulePanel({
  row,
  onEdit,
  onRemove,
  onClose,
}: {
  row: RuleRow;
  onEdit: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const action = actionOf(row.kind);
  const { models, params } = row.rule;
  const protocols = models?.length ? protocolsOf(models) : [];
  // One protocol is a fact beside its label; one for each model is a list, under its own heading.
  const isList = protocols.length > 1;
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
        <>
          <Button
            label={t("payload.row.edit")}
            icon={<Icon icon={icons.edit} size="sm" />}
            onClick={onEdit}
          />
          <Button
            label={t("payload.row.remove")}
            icon={<Icon icon={icons.delete} size="sm" />}
            onClick={onRemove}
          />
        </>
      }
      facts={protocols.length === 1 ? [[t("payload.add.protocol"), protocols[0]]] : undefined}
      record={
        <VStack gap={roles.gap.card}>
          {isList && (
            <PanelBlock title={t("payload.add.protocol")}>
              <VStack gap={1}>
                {protocols.map((line, i) => (
                  <Text key={i} wordBreak="break-word">
                    {line}
                  </Text>
                ))}
              </VStack>
            </PanelBlock>
          )}
          {params ? (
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
          )}
        </VStack>
      }
      onClose={onClose}
    />
  );
}
