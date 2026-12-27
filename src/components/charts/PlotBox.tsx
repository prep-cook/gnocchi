// The heading and the box of a chart: its plot, why it is empty, or a grey box on its way.
import type { MouseEvent, ReactNode } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading } from "@astryxdesign/core/Text";
import { focusOutlineStyles } from "@astryxdesign/core/utils/focusOutline.stylex";
import { chartPlot } from "../../themes/site/charts.ts";
import { roles } from "../../themes/site/roles.ts";
import { Bone } from "../LineSkeleton.tsx";
import { Titled } from "../Titled.tsx";

/**
 * recharts 3 makes the SVG a tab stop (arrow keys move its tooltip) and focuses an inner layer on
 * click, where the browser draws its own square outline. A pointer press inside the box does not
 * move focus, so that outline never appears; keyboard focus still reaches the chart, and the box
 * draws the Astryx focus ring around it.
 */
function keepFocus(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
}

/** Why a plot would be an empty grid. */
export type Empty = { icon: IconProps["icon"]; title: string };

/** Without `empty` and `children` a grey box of the plot's size stands in. */
export function PlotBox({
  icon,
  name,
  empty,
  isShort = false,
  children,
}: {
  icon: IconProps["icon"];
  name: string;
  empty: Empty | null | undefined;
  isShort?: boolean;
  children: ReactNode;
}) {
  return (
    <VStack gap={roles.gap.heading}>
      <Titled icon={icon}>
        <Heading level={3} accessibilityLevel={2}>
          {name}
        </Heading>
      </Titled>
      <VStack
        role="group"
        aria-label={name}
        hAlign={empty ? "center" : undefined}
        vAlign={empty ? "center" : undefined}
        xstyle={[focusOutlineStyles.focusWithin, chartPlot.plot, isShort && chartPlot.short]}
        onMouseDownCapture={keepFocus}
      >
        {empty ? (
          <EmptyState
            icon={<Icon icon={empty.icon} size="lg" />}
            title={empty.title}
            headingLevel={roles.heading.card}
            isCompact
          />
        ) : (
          children || <Bone />
        )}
      </VStack>
    </VStack>
  );
}
