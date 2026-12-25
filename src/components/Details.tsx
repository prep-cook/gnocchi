// What a row opens, in PageFrame's panel or the phone's sheet, always in one order: name, state,
// one sentence, what can be done, the facts, the record.
import type { ReactNode } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Heading, Text } from "@astryxdesign/core/Text";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";

/**
 * The title row, as tall as the page's own so the two titles are level, with the state under it. A
 * title of several lines grows downwards: its first line and the button stay where they are.
 * The phone's sheet has its handle to close it, so the button is the panel's alone.
 */
function DetailsHeader({
  title,
  onClose,
  children,
}: {
  title: string;
  /** Absent where the details always stand beside the list. */
  onClose?: () => void;
  children?: ReactNode;
}) {
  const isMobile = useAppShellMobile().isMobile;
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="start">
        <StackItem size="fill">
          {/* Half of what the row is taller than the heading's line (32 and 24). */}
          <VStack paddingBlock={1}>
            <Heading level={roles.heading.details} accessibilityLevel={roles.heading.section}>
              {title}
            </Heading>
          </VStack>
        </StackItem>
        {onClose && !isMobile && (
          <HStack vAlign="center" height={layout.headerControl}>
            <IconButton
              label={t("app.panel.close")}
              variant={roles.rowAction.variant}
              size={roles.rowAction.size}
              icon={<Icon icon="close" size="sm" />}
              onClick={onClose}
            />
          </HStack>
        )}
      </HStack>
      {children}
    </VStack>
  );
}

export function Details({
  title,
  state,
  note,
  actions,
  facts,
  record,
  onClose,
}: {
  title: string;
  state: ReactNode;
  note?: string;
  actions?: ReactNode;
  facts?: readonly (readonly [label: string, value: ReactNode])[];
  record?: ReactNode;
  /** Absent where the details always stand beside the list. */
  onClose?: () => void;
}) {
  return (
    <VStack gap={roles.gap.card}>
      <DetailsHeader title={title} onClose={onClose}>
        {state}
      </DetailsHeader>
      {note && <Text wordBreak="break-word">{note}</Text>}
      {actions && <HStack gap={2}>{actions}</HStack>}
      {facts && (
        <MetadataList columns="single" label={{ position: "start", width: layout.detailLabel }}>
          {facts.map(([label, value]) => (
            <MetadataListItem key={label} label={label}>
              {value}
            </MetadataListItem>
          ))}
        </MetadataList>
      )}
      {record}
    </VStack>
  );
}
