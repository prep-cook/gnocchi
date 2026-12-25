/**
 * The recharts-backed plots, loaded on demand through `loadPlots.ts` so recharts stays out of the
 * first paint. Hovering a plot, or focusing it and pressing the arrow keys (recharts' keyboard
 * layer), shows one tooltip for that bucket. Animation is off: the data refreshes every
 * 10 s and must not replay.
 */
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import type { Buckets } from "../../lib/credentials.ts";
import { currentLocale } from "../../lib/i18n.ts";
import { chartGeometry, series } from "../../themes/site/charts.ts";
import { LegendDot, type Series } from "./ChartFrame.tsx";

export type Names = { requests: string; failed: string };
type TipItem = { label: string; value: string; series: Series };

const count = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);

function ChartTip({ heading, items }: { heading?: string; items?: TipItem[] }) {
  if (heading === undefined || !items) return null;
  return (
    <VStack aria-live="polite">
      <Card padding={3} elevation="med">
        <VStack gap={1}>
          <Text type="supporting" color="secondary">
            {heading}
          </Text>
          {items.map((item) => (
            <HStack key={item.label} gap={4} vAlign="center" justify="between" wrap="nowrap">
              <LegendDot series={item.series} label={item.label} />
              <Text weight="semibold" hasTabularNumbers textWrap="nowrap">
                {item.value}
              </Text>
            </HStack>
          ))}
        </VStack>
      </Card>
    </VStack>
  );
}

const { margin, tick, grid, cursor, minTickGap } = chartGeometry;
const axis = { tick, axisLine: false, tickLine: false } as const;

type BucketRow = { tick: string; full: string; ok: number; failed: number };

/** Requests per bucket, oldest first: the succeeded part in the volume colour, failures on top. */
export function TrafficPlot({
  categories,
  buckets,
  names,
}: {
  /** One per bucket: the axis label and the tooltip heading. */
  categories: readonly { tick: string; full: string }[];
  buckets: Buckets;
  names: Names;
}) {
  const rows: BucketRow[] = categories.map((category, i) => {
    const failed = buckets.failed[i] ?? 0;
    return { ...category, ok: (buckets.total[i] ?? 0) - failed, failed };
  });
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={margin}>
        <CartesianGrid horizontal vertical={false} stroke={grid} />
        <XAxis
          dataKey="tick"
          interval="equidistantPreserveStart"
          minTickGap={minTickGap}
          {...axis}
        />
        <YAxis width="auto" allowDecimals={false} tickFormatter={count} {...axis} />
        <Tooltip
          isAnimationActive={false}
          cursor={{ fill: cursor }}
          content={({ active, payload }) => {
            const row = active ? (payload?.[0]?.payload as BucketRow | undefined) : undefined;
            return (
              <ChartTip
                heading={row?.full}
                items={
                  row && [
                    { label: names.requests, value: count(row.ok + row.failed), series: "volume" },
                    { label: names.failed, value: count(row.failed), series: "failed" },
                  ]
                }
              />
            );
          }}
        />
        <Bar dataKey="ok" stackId="requests" fill={series.volume} isAnimationActive={false} />
        <Bar dataKey="failed" stackId="requests" fill={series.failed} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
