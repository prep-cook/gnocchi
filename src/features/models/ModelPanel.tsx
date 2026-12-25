// The open model's facts in the detail panel, as table-grouped's TaskDetailPanel lists a task's:
// a MetadataList with the label column at the start, so every label keeps one gap to its value.
import { X } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Heading, Text } from "@astryxdesign/core/Text";
import { icons } from "../../components/icons.ts";
import { ProviderLabel } from "../../components/ProviderIcon.tsx";
import { label } from "../../lib/credentials.ts";
import { list, t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { limitText, ModelId, statusOf, type ModelActions } from "./CatalogTable.tsx";
import { isPartlyExcluded, type ModelRow } from "./modelConfig.ts";

/** Why nothing can serve the model, or its status with the pattern that hides it. */
function statusLine(row: ModelRow) {
  if (!row.excludedBy) return statusOf(row);
  const pattern = row.excludedBy;
  if (!isPartlyExcluded(row)) return t("models.panel.excludedBy", { pattern });
  if (row.down) return statusOf(row);
  const sources = [...(row.servedBy ?? []), ...(row.isPartial ? [t("models.panel.some")] : [])];
  return t("models.panel.partlyExcludedBy", { pattern, sources: list(sources) });
}

export function ModelPanel({
  row,
  actions,
  onClose,
}: {
  row: ModelRow;
  actions: ModelActions;
  onClose: () => void;
}) {
  return (
    <VStack gap={roles.gap.card}>
      <HStack gap={2} vAlign="start">
        <StackItem size="fill">
          <Heading level={roles.heading.section}>{row.name || row.id}</Heading>
        </StackItem>
        <IconButton
          label={t("models.panel.close")}
          variant={roles.rowAction.variant}
          size={roles.rowAction.size}
          icon={<Icon icon={X} size="sm" />}
          onClick={onClose}
        />
      </HStack>
      <HStack gap={2} wrap="wrap">
        <Button
          label={t("models.row.addAlias")}
          variant="secondary"
          icon={<Icon icon={icons.add} />}
          onClick={() => actions.onAlias(row)}
        />
        {row.excludedBy && (
          <Button
            label={t("models.row.allow")}
            variant="secondary"
            icon={<Icon icon={icons.allow} />}
            onClick={() => actions.onAllow(row)}
          />
        )}
        {(!row.excludedBy || row.isPartial) && (
          <Button
            label={t("models.row.exclude")}
            variant="secondary"
            icon={<Icon icon={icons.exclude} />}
            onClick={() => actions.onExclude(row)}
          />
        )}
      </HStack>
      <MetadataList label={{ position: "start" }}>
        <MetadataListItem label={t("models.col.model")}>
          <ModelId id={row.id} />
        </MetadataListItem>
        <MetadataListItem label={t("models.col.family")}>
          <ProviderLabel provider={row.channel} color="secondary">
            {label(row.channel)}
          </ProviderLabel>
        </MetadataListItem>
        <MetadataListItem label={t("models.col.status")}>{statusLine(row)}</MetadataListItem>
        <MetadataListItem label={t("models.col.aliases")}>
          {row.aliases.length ? (
            <Text type={roles.textType.identifier}>{row.aliases.join(", ")}</Text>
          ) : (
            t("models.row.noAlias")
          )}
        </MetadataListItem>
        <MetadataListItem label={t("models.panel.context")}>
          {limitText(row.context)}
        </MetadataListItem>
        <MetadataListItem label={t("models.panel.output")}>
          {limitText(row.output)}
        </MetadataListItem>
      </MetadataList>
    </VStack>
  );
}
