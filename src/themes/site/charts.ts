import * as stylex from "@stylexjs/stylex";

// The charts' colours and geometry (src/components/charts/). Series colours are theme variables
// that recharts takes as fill: the chart colour for requests, the error status colour for failures.
export const series = {
  total: "var(--color-data-categorical-blue)",
  failed: "var(--color-error)",
} as const;

/** The logo's tone (src/app/Brand.tsx). */
export const logoColor = "var(--color-data-categorical-orange)";

// Recharts takes numbers as px. The grid lines end where the cards above end.
export const chartGeometry = {
  margin: { top: 12, right: 0, left: 0, bottom: 4 },
  // The small plot of a card: half a line over the highest number, and the line of times.
  sparkMargin: { top: 8, right: 0, left: 0, bottom: 0 },
  sparkTimes: 20,
  radius: [4, 4, 0, 0] as [number, number, number, number],
  axisWidth: 40,
  barGap: "30%",
  ticks: 5,
  fewTicks: 3,
  tick: { fontSize: "var(--font-size-sm)", fill: "var(--color-text-secondary)" },
  grid: "var(--color-border)",
  // The hover band behind a bar: the translucent overlay. tint-hover is an opaque mixing
  // base, so it would draw a solid band.
  cursor: "var(--color-overlay-hover)",
  minTickGap: 16,
} as const;

// The plot box. It clips its content: the focused recharts SVG fills it, so the browser's own
// focus outline around the SVG is cut off and only the Astryx ring around the box shows (recharts
// sets the SVG's style itself, so the outline cannot be turned off on the SVG).
export const chartPlot = stylex.create({
  // 14rem, 12rem on a phone (the media query is layout.phone; StyleX takes only a literal key).
  plot: {
    height: { default: "14rem", "@media (max-width: 47.99rem)": "12rem" },
    width: "100%",
    overflow: "hidden",
  },
  // Failures, under the requests, on their own scale.
  short: { height: "8rem" },
});
