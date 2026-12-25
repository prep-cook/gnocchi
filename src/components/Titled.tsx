import type { ReactNode } from "react";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { icons } from "./icons.ts";

/** A title with its icon before it: metric cards, provider cards and chart headings. */
export function Titled({ icon, children }: { icon: IconProps["icon"]; children: ReactNode }) {
  return (
    <HStack gap={2} vAlign="center">
      <Icon icon={icon} size="sm" color="secondary" />
      {children}
    </HStack>
  );
}

const colors = {
  attention: "error",
  waiting: "warning",
  ready: "success",
  off: "secondary",
  info: "secondary",
} as const;
export type State = keyof typeof colors;

/** A state as icon and words, so it does not rest on colour alone. */
export function StateText({ state, children }: { state: State; children: string }) {
  return (
    <HStack gap={2} vAlign="center">
      <Icon icon={icons[state]} size="sm" color={colors[state]} />
      <Text type="supporting" color="secondary">
        {children}
      </Text>
    </HStack>
  );
}
