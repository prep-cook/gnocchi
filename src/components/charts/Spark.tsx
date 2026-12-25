// A source's requests as bars without axes, for a tile.
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { sum } from "../../lib/credentials.ts";
import { layout } from "../../themes/site/layout.ts";
import { usePlots } from "./loadPlots.ts";

/**
 * `total` null when the history is not known. Without a request there is a dash, as an empty plot
 * would say nothing. `label` names the bars; an unknown history has no name to give.
 */
export function Spark({ total, label }: { total: number[] | null; label: string }) {
  const hasRequests = !!total && sum(total) > 0;
  const plots = usePlots(hasRequests);
  const named = total ? ({ role: "img", "aria-label": label } as const) : { "aria-hidden": true };
  return (
    <VStack height={layout.spark.height} vAlign="center" {...named}>
      {!hasRequests ? (
        <Text type="supporting" color="secondary">
          —
        </Text>
      ) : (
        plots && <plots.SparkPlot total={total} height={layout.spark.height} />
      )}
    </VStack>
  );
}
