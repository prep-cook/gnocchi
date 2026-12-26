import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { HStack, StackItem } from "@astryxdesign/core/Layout";

const styles = stylex.create({
  // Far more than the name's own, so that the name is cut only once the fact is gone.
  first: { flexShrink: 1000 },
});

/** A row's name with a further fact on its line; the name keeps its room, and the fact is cut first. */
export function Beside({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <HStack gap={2} vAlign="center" width="100%">
      {name}
      <StackItem size="fill" xstyle={styles.first}>
        {children}
      </StackItem>
    </HStack>
  );
}
