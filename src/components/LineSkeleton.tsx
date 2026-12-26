import * as stylex from "@stylexjs/stylex";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Skeleton, type SkeletonProps } from "@astryxdesign/core/Skeleton";
import { Heading, Text } from "@astryxdesign/core/Text";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";

// Astryx holds the pulse at its faintest step when motion is reduced, too faint to see.
const styles = stylex.create({
  still: { opacity: { default: null, "@media (prefers-reduced-motion: reduce)": 1 } },
});

/** A grey shape in the place of something still loading. */
export const Bone = (props: Pick<SkeletonProps, "width" | "height" | "radius" | "index">) => (
  <Skeleton {...props} xstyle={styles.still} />
);

/** A line still loading inside a text element of its own, which gives it that element's height. */
export const BoneLine = ({
  width = layout.valueSkeleton.width,
  index = 0,
}: {
  width?: string;
  index?: number;
}) => (
  <HStack height={layout.lineSkeleton.line} width="100%" vAlign="center">
    <Bone width={width} height={layout.lineSkeleton.bar} radius={1} index={index} />
  </HStack>
);

/**
 * One line of text still loading: as tall as a line of the text `role` names, so the text that
 * replaces it moves nothing.
 */
export function LineSkeleton({
  role,
  width,
  index,
}: {
  role: "heading" | "body" | "supporting";
  width?: string;
  index?: number;
}) {
  const line = <BoneLine width={width} index={index} />;
  if (role === "heading")
    return (
      <VStack gap={0} aria-hidden>
        <Heading level={roles.heading.section}>{line}</Heading>
      </VStack>
    );
  // A block itself, with no wrapper to make it one: a table draws many of these.
  if (role === "supporting")
    return (
      <Text type={roles.textType.supporting} display="block" aria-hidden>
        {line}
      </Text>
    );
  return (
    <Text type={roles.textType.body} display="block" aria-hidden>
      {line}
    </Text>
  );
}
