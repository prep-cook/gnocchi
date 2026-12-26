// A source's requests as bars for a tile: few enough that each has room for its number.
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { bucketMinutes, merged, type Traffic } from "../../lib/traffic.ts";
import { layout } from "../../themes/site/layout.ts";
import { usePlots } from "./loadPlots.ts";

const Mark = ({ children }: { children: string }) => (
  <Text type="supporting" color="secondary" hasTabularNumbers>
    {children}
  </Text>
);

/**
 * Without a request there are no bars, and the box keeps its height, so the cards of a row stay
 * level. The figures beside it say the numbers, so a screen reader skips it.
 */
export function Spark({ traffic }: { traffic: Traffic | null }) {
  const hasRequests = !!traffic && sum(traffic.total) > 0;
  const plots = usePlots(hasRequests);
  const { height, buckets } = layout.spark;
  // A bucket reads "14:50-15:00".
  const start = traffic?.times[0]?.split("-")[0];
  const end = traffic?.times.at(-1)?.split("-")[1];
  return (
    <VStack gap={1} aria-hidden>
      <Mark>{t("overview.tile.every", { minutes: buckets * bucketMinutes })}</Mark>
      <VStack height={height}>
        {hasRequests && plots && (
          <plots.SparkPlot traffic={merged(traffic, buckets)} height={height} />
        )}
      </VStack>
      <HStack hAlign="between" wrap="nowrap">
        <Mark>{start || "\u00a0"}</Mark>
        <Mark>{end || "\u00a0"}</Mark>
      </HStack>
    </VStack>
  );
}
