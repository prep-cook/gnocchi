/**
 * The recharts-backed plot, loaded on demand through `loadPlots.ts` so recharts stays out of the
 * first paint. Hovering it, or focusing it and pressing the arrow keys (recharts' keyboard layer),
 * shows one tooltip for that bucket. Animation is off: the data refreshes every 10 s and must not
 * replay.
 */
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { currentLocale } from "../../lib/i18n.ts";
import { chartGeometry, series } from "../../themes/site/charts.ts";
import type { Bucket } from "./buckets.ts";

const { margin, radius, tick, grid, cursor, minTickGap } = chartGeometry;
const axis = { tick, axisLine: false, tickLine: false } as const;

const count = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);

export function TrafficPlot({
  rows,
  field,
  name,
  isShort,
}: {
  rows: Bucket[];
  field: "total" | "failed";
  name: string;
  isShort: boolean;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={margin} barCategoryGap={chartGeometry.barGap}>
        <CartesianGrid vertical={false} stroke={grid} />
        <XAxis
          dataKey="tick"
          interval="equidistantPreserveStart"
          minTickGap={minTickGap}
          {...axis}
        />
        <YAxis
          width={chartGeometry.axisWidth}
          tickCount={isShort ? chartGeometry.fewTicks : chartGeometry.ticks}
          allowDecimals={false}
          tickFormatter={count}
          {...axis}
        />
        <Tooltip
          isAnimationActive={false}
          cursor={{ fill: cursor }}
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <VStack aria-live="polite">
                <Card padding={3}>
                  <VStack gap={1}>
                    <Text type="supporting" color="secondary">
                      {label}
                    </Text>
                    <Text type="label" hasTabularNumbers>
                      {`${name} ${count(Number(payload[0].value))}`}
                    </Text>
                  </VStack>
                </Card>
              </VStack>
            ) : null
          }
        />
        <Bar dataKey={field} fill={series[field]} radius={radius} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** The requests of one source as bars alone: no axes, grid or tooltip. */
export function SparkPlot({ total, height }: { total: number[]; height: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      {/* No tab stop: there is no tooltip to walk, and the caller names the bars. */}
      <BarChart
        data={total.map((n) => ({ n }))}
        margin={{ top: 0, right: 0, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <Bar dataKey="n" fill={series.total} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
