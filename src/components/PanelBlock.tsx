import type { ReactNode } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading } from "@astryxdesign/core/Text";
import { roles } from "../themes/site/roles.ts";

export function PanelBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <VStack gap={roles.gap.heading}>
      <Heading level={roles.heading.inCard} accessibilityLevel={3}>
        {title}
      </Heading>
      {children}
    </VStack>
  );
}
