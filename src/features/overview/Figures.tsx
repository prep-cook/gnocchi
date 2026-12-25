// The four figures, each a link to the page that explains it.
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import type { IconProps } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { LineSkeleton } from "../../components/LineSkeleton.tsx";
import { Titled } from "../../components/Titled.tsx";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";

/** `value` and `note` are null when the read behind them failed. */
export type Figure = {
  label: string;
  value: string | null;
  note: string | null;
  href: string;
  icon: IconProps["icon"];
};

function FigureCard({ figure, isLoading }: { figure: Figure; isLoading: boolean }) {
  const { label, href, icon } = figure;
  const value = figure.value ?? "—";
  return (
    <ClickableCard
      label={isLoading ? label : t("overview.figures.card", { label, value })}
      href={href}
      padding={roles.card.padding}
      height="100%"
    >
      <VStack gap={2}>
        <Titled icon={icon}>
          <Heading level={4} accessibilityLevel={2}>
            {label}
          </Heading>
        </Titled>
        {isLoading ? (
          <LineSkeleton role="heading" />
        ) : (
          <Heading level={2} accessibilityLevel={3}>
            {value}
          </Heading>
        )}
        {isLoading ? (
          <LineSkeleton role="supporting" width={layout.tableSkeleton.other} />
        ) : (
          <Text type="supporting" color="secondary">
            {figure.note ?? "\u00a0"}
          </Text>
        )}
      </VStack>
    </ClickableCard>
  );
}

export function Figures({ figures, isLoading }: { figures: Figure[]; isLoading: boolean }) {
  return (
    <Grid columns={{ minWidth: layout.metricCardMin, max: 4, repeat: "fit" }} gap={4}>
      {figures.map((figure) => (
        <FigureCard key={figure.href} figure={figure} isLoading={isLoading} />
      ))}
    </Grid>
  );
}
