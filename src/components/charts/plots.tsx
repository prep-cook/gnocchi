/**
 * The recharts-backed plot, loaded on demand through `loadPlots.ts` so recharts stays out of the
 * first paint. A pointer on a bar shows one tooltip for that bucket; on a traffic plot, focus and
 * the arrow keys (recharts' keyboard layer) do too. Animation is off: the data refreshes every 10 s
 * and must not replay.
 */
import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@astryxdesign/core/Card";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { currentLocale, t } from "../../lib/i18n.ts";
import type { Traffic } from "../../lib/traffic.ts";
import { chartGeometry, series } from "../../themes/site/charts.ts";
import { layout } from "../../themes/site/layout.ts";
import type { Bucket } from "./buckets.ts";

const { margin, radius, tick, grid, cursor, minTickGap } = chartGeometry;
const axis = { tick, axisLine: false, tickLine: false } as const;

const count = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);

/** A number in the room over a narrow bar: 1.2K. */
const short = (n: number) =>
  new Intl.NumberFormat(currentLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(
    n,
  );

// The band behind the bar under the pointer.
const hover = { isAnimationActive: false, cursor: { fill: cursor } } as const;

/** The tooltip of both plots: a bar's time and its figures, one a line. */
function BarNote({ time, figures }: { time: ReactNode; figures: [name: string, n: number][] }) {
  return (
    <VStack aria-live="polite">
      <Card padding={3}>
        <VStack gap={1}>
          <Text type="supporting" color="secondary">
            {time}
          </Text>
          {figures.map(([name, n]) => (
            <Text key={name} type="label" hasTabularNumbers>
              {`${name} ${count(n)}`}
            </Text>
          ))}
        </VStack>
      </Card>
    </VStack>
  );
}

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
          {...hover}
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <BarNote time={label} figures={[[name, Number(payload[0].value)]]} />
            ) : null
          }
        />
        <Bar dataKey={field} fill={series[field]} radius={radius} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

type SparkBar = { time: string; total: number; failed: number; served: number };

/** The requests of one source as bars without axes or grid: each its number, and its failed part. */
export function SparkPlot({ traffic, height }: { traffic: Traffic; height: number }) {
  // A finger's tap opens the card the bars are in, so only a pointer gets the tooltip.
  const isTouch = useMediaQuery(layout.touch);
  const bars: SparkBar[] = traffic.times.map((time, i) => {
    const total = traffic.total[i] ?? 0;
    const failed = traffic.failed[i] ?? 0;
    return { time, total, failed, served: total - failed };
  });
  return (
    <ResponsiveContainer width="100%" height={height}>
      {/* No tab stop: the bars are part of the card's one link. */}
      <BarChart data={bars} margin={chartGeometry.sparkMargin} accessibilityLayer={false}>
        {!isTouch && (
          <Tooltip
            {...hover}
            // Above the pointer: the plot is too low to hold it.
            allowEscapeViewBox={{ y: true }}
            reverseDirection={{ y: true }}
            content={({ active, payload }) => {
              const bar = active ? (payload?.[0]?.payload as SparkBar | undefined) : undefined;
              return bar ? (
                <BarNote
                  time={bar.time}
                  figures={[
                    [t("usage.traffic.requests"), bar.total],
                    [t("usage.traffic.failed"), bar.failed],
                  ]}
                />
              ) : null;
            }}
          />
        )}
        <Bar dataKey="served" stackId="bucket" fill={series.total} isAnimationActive={false} />
        <Bar dataKey="failed" stackId="bucket" fill={series.failed} isAnimationActive={false} />
        {/* The numbers hang on a clear bar over the stack; a bar without a height has no label. */}
        <XAxis dataKey="time" hide />
        <XAxis xAxisId="numbers" dataKey="time" hide />
        <Bar
          dataKey="total"
          xAxisId="numbers"
          fill="transparent"
          minPointSize={1}
          isAnimationActive={false}
        >
          <LabelList dataKey="total" position="top" formatter={(n) => short(Number(n))} {...tick} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
