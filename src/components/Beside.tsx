import type { ReactNode } from "react";
import { HStack, StackItem } from "@astryxdesign/core/Layout";

/** A row's name with a further fact on its line; the name keeps its room, and the fact is cut first. */
export function Beside({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <HStack gap={2} vAlign="center" width="100%">
      {name}
      <StackItem size="fill">{children}</StackItem>
    </HStack>
  );
}
