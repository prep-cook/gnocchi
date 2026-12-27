/**
 * The recharts-backed plot, loaded on demand through `loadPlots.ts` so recharts stays out of the
 * first paint. A pointer on a bar shows one tooltip for that bar; except on a card's small plot,
 * focus and the arrow keys (recharts' keyboard layer) do too. Animation is off: the data refreshes
 * by itself and must not replay.
 */
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@astryxdesign/core/Card";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { currentLocale, t } from "../../lib/i18n.ts";
import type { Traffic } from "../../lib/traffic.ts";
import { chartGeometry, series } from "../../themes/site/charts.ts";
import { layout } from "../../themes/site/layout.ts";
import type { Bucket } from "./buckets.ts";
import type { CostDay } from "./DailyCost.tsx";

const { margin, radius, tick, grid, cursor, minTickGap } = chartGeometry;
const axis = { tick, axisLine: false, tickLine: false } as const;

const count = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);

/** A number on the narrow axis: 1.2K. */
const short = (n: number) =>
  new Intl.NumberFormat(currentLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(
    n,
  );

/** Dollars on the narrow axis: $1.25K, and $0.002 where a day costs next to nothing. */
const shortUsd = (n: number) =>
  new Intl.NumberFormat(currentLocale(), {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    notation: "compact",
    maximumSignificantDigits: 3,
  }).format(n);

// The band behind the bar under the pointer.
const hover = { isAnimationActive: false, cursor: { fill: cursor } } as const;

/** The tooltip of every plot: a bar's time and its figures, one a line. */
function BarNote({ time, figures }: { time: string; figures: [name: string, value: string][] }) {
  return (
    <VStack aria-live="polite">
      <Card padding={3}>
        <VStack gap={1}>
          <Text type="supporting" color="secondary">
            {time}
          </Text>
          {figures.map(([name, value]) => (
            <Text key={name} type="label" hasTabularNumbers>
              {`${name} ${value}`}
            </Text>
          ))}
        </VStack>
      </Card>
    </VStack>
  );
}

/** One bar per row over the row's `tick`, on the scale `yAxis` draws. */
function BarPlot<Row extends { tick: string }>({
  rows,
  field,
  fill,
  yAxis,
  noteOf,
}: {
  rows: Row[];
  field: keyof Row;
  fill: string;
  yAxis: ReactNode;
  noteOf: (row: Row) => ReactNode;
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
        {yAxis}
        <Tooltip
          {...hover}
          content={({ active, payload }) => {
            const row = active ? (payload?.[0]?.payload as Row | undefined) : undefined;
            return row ? noteOf(row) : null;
          }}
        />
        <Bar
          dataKey={(row: Row) => row[field]}
          fill={fill}
          radius={radius}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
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
    <BarPlot
      rows={rows}
      field={field}
      fill={series[field]}
      yAxis={
        <YAxis
          width={chartGeometry.axisWidth}
          tickCount={isShort ? chartGeometry.fewTicks : chartGeometry.ticks}
          allowDecimals={false}
          tickFormatter={count}
          {...axis}
        />
      }
      noteOf={(row) => <BarNote time={row.tick} figures={[[name, count(row[field])]]} />}
    />
  );
}

/** The cost of each day; a day without usage keeps its slot. */
export function CostPlot({ days }: { days: CostDay[] }) {
  return (
    <BarPlot
      rows={days}
      field="amount"
      fill={series.total}
      yAxis={
        <YAxis width="auto" tickCount={chartGeometry.ticks} tickFormatter={shortUsd} {...axis} />
      }
      noteOf={(day) => (
        <BarNote
          time={day.date}
          figures={[
            [t("usage.cost.title"), day.cost],
            [t("usage.cost.tokens"), day.tokens],
          ]}
        />
      )}
    />
  );
}

type SparkBar = { time: string; tick: string; total: number; failed: number; served: number };

/** The requests of one source as bars on small axes, the failed part on each bar. */
export function SparkPlot({ traffic, height }: { traffic: Traffic; height: number }) {
  // A finger's tap opens the card the bars are in, so only a pointer gets the tooltip.
  const isTouch = useMediaQuery(layout.touch);
  const bars: SparkBar[] = traffic.times.map((time, i) => {
    const total = traffic.total[i];
    const failed = traffic.failed[i];
    // A bucket reads "14:50-15:00".
    return { time, tick: time.split("-")[0], total, failed, served: total - failed };
  });
  return (
    <ResponsiveContainer width="100%" height={height}>
      {/* No tab stop: the bars are part of the card's one link. */}
      <BarChart data={bars} margin={chartGeometry.sparkMargin} accessibilityLayer={false}>
        <CartesianGrid vertical={false} stroke={grid} />
        <XAxis
          dataKey="tick"
          interval="preserveStartEnd"
          minTickGap={minTickGap}
          height={chartGeometry.sparkTimes}
          {...axis}
        />
        <YAxis
          width="auto"
          tickCount={chartGeometry.fewTicks}
          allowDecimals={false}
          tickFormatter={short}
          {...axis}
        />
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
                    [t("usage.traffic.requests"), count(bar.total)],
                    [t("usage.traffic.failed"), count(bar.failed)],
                  ]}
                />
              ) : null;
            }}
          />
        )}
        <Bar dataKey="served" stackId="bucket" fill={series.total} isAnimationActive={false} />
        <Bar dataKey="failed" stackId="bucket" fill={series.failed} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
