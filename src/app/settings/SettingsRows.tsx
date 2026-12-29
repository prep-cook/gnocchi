// The rows of the settings dialog: a muted card of divided rows, each row a name and its
// explanation with the control beside it, or under it once the panel is narrow.

import { Children, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { HStack, Stack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { roles } from "../../themes/site/roles.ts";

/** One setting, as the dialog lists it and its search finds it. */
export type SettingsEntry = {
  id: string;
  title: string;
  hint?: string;
  icon: IconProps["icon"];
  control: ReactNode;
  /** The hint changes while the dialog is open, so a change is read out. */
  isLive?: boolean;
  /** The control is several fields high, so the name stands beside the first of them. */
  isTall?: boolean;
};

/** Settings that stand on one card. */
export type SettingsGroup = { title: string; entries: SettingsEntry[] };

/** The panel column rows measure themselves against. */
const PANEL_CONTAINER = "settings-panel";

// Every row on a panel goes from two columns to one at the same width, measured on the panel
// rather than the viewport (the template's 480px).
const ROW_STACK = "@container settings-panel (max-width: 30rem)";

const ROW_PADDING = 4;

export const row = stylex.create({
  panel: {
    containerType: "inline-size",
    containerName: PANEL_CONTAINER,
  },
  line: {
    display: "flex",
    flexDirection: { default: "row", [ROW_STACK]: "column" },
    alignItems: { default: "center", [ROW_STACK]: "stretch" },
    gap: { default: "var(--spacing-3)", [ROW_STACK]: "var(--spacing-2)" },
  },
  tall: {
    alignItems: { default: "flex-start", [ROW_STACK]: "stretch" },
  },
  // A flex item shrinks by default, and a shrinking SegmentedControl wraps its longest label.
  control: {
    flexShrink: 0,
  },
});

/** A filled, divided group of rows; the rows carry the inset, so the card has none. */
export function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <VStack gap={1.5}>
      <Text type="supporting" weight={roles.textWeight.emphasis} color="secondary">
        {title}
      </Text>
      <Card padding={0} width="100%" variant="muted">
        <VStack as="ul" role="list" gap={0}>
          {rows.map((item, index) => (
            <VStack key={index} as="li" gap={0}>
              {index > 0 && <Divider variant="subtle" />}
              {item}
            </VStack>
          ))}
        </VStack>
      </Card>
    </VStack>
  );
}

/**
 * One setting: icon, name and explanation, then the control. Pass the control `isLabelHidden`: the
 * row is its visible label.
 */
export function SettingsRow({ id, title, hint, icon, control, isLive, isTall }: SettingsEntry) {
  return (
    <VStack padding={ROW_PADDING} gap={2} data-setting={id}>
      <Stack xstyle={[row.line, isTall && row.tall]}>
        <StackItem size="fill">
          <HStack gap={2} vAlign="start">
            {/* Half a step down: a glyph is centred in its box, a cap height sits low in its line. */}
            <VStack paddingBlockStart={0.5}>
              <Icon icon={icon} size="sm" color="secondary" />
            </VStack>
            <VStack gap={0.5}>
              <Text type="label">{title}</Text>
              {hint && (
                <Text type="supporting" color="secondary" role={isLive ? "status" : undefined}>
                  {hint}
                </Text>
              )}
            </VStack>
          </HStack>
        </StackItem>
        <VStack xstyle={row.control}>{control}</VStack>
      </Stack>
    </VStack>
  );
}
