// A source's requests as bars on small axes, for a tile.
import { VStack } from "@astryxdesign/core/Layout";
import { sum } from "../../lib/credentials.ts";
import type { Traffic } from "../../lib/traffic.ts";
import { layout } from "../../themes/site/layout.ts";
import { usePlots } from "./loadPlots.ts";

/**
 * Without a request there are no bars, and the box keeps its height, so the cards of a row stay
 * level. The figures beside it say the numbers, so a screen reader skips it.
 */
export function Spark({ traffic }: { traffic: Traffic | null }) {
  const hasRequests = !!traffic && sum(traffic.total) > 0;
  const plots = usePlots(hasRequests);
  return (
    <VStack height={layout.spark.height} aria-hidden>
      {hasRequests && plots && <plots.SparkPlot traffic={traffic} height={layout.spark.height} />}
    </VStack>
  );
}
