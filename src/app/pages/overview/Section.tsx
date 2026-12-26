import type { ReactNode } from "react";
import type { IconProps } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading } from "@astryxdesign/core/Text";
import { Titled } from "../../../components/Titled.tsx";
import { roles } from "../../../themes/site/roles.ts";

/** A heading with its icon over what it heads; `end` stands at the heading's end. */
export function Section({
  icon,
  title,
  end,
  children,
}: {
  icon: IconProps["icon"];
  title: string;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <VStack gap={roles.gap.heading}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <Titled icon={icon}>
          <Heading level={roles.heading.card} accessibilityLevel={roles.heading.section}>
            {title}
          </Heading>
        </Titled>
        {end}
      </HStack>
      {children}
    </VStack>
  );
}
