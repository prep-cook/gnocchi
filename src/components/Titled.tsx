import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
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

// Lets a line in a row give way, so that what follows the state stays whole.
const styles = stylex.create({ cut: { minWidth: 0 } });

const colors = {
  attention: "error",
  waiting: "warning",
  ready: "success",
  off: "secondary",
  info: "secondary",
} as const;
export type State = keyof typeof colors;

/** A state as icon and words, so it does not rest on colour alone. */
export function StateText({
  state,
  isOneLine,
  children,
}: {
  state: State;
  /** Cut where it does not fit, as in a table's row. */
  isOneLine?: boolean;
  children: string;
}) {
  return (
    <HStack gap={2} vAlign="center" xstyle={isOneLine && styles.cut}>
      <Icon icon={icons[state]} size="sm" color={colors[state]} />
      <Text
        type="supporting"
        color="secondary"
        maxLines={isOneLine ? 1 : 0}
        wordBreak={isOneLine ? undefined : "break-word"}
      >
        {children}
      </Text>
    </HStack>
  );
}
