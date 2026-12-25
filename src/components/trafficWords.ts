// The totals of the last 200 minutes in words, for Overview and Usage.
import type { Buckets } from "../lib/credentials.ts";
import { currentLocale, t } from "../lib/i18n.ts";
import { failures } from "../lib/traffic.ts";

/** The server writes a bucket as "14:50-15:00"; a range takes an en dash. */
export const span = (time: string) => time.replace("-", "–");

/** One decimal, rounded up so any failure reads at least 0.1 %; only all failed reads 100 %. */
function percent(failed: number, total: number) {
  const shown = failed === total ? 1 : Math.min(0.999, Math.ceil((failed / total) * 1000) / 1000);
  return new Intl.NumberFormat(currentLocale(), {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(shown);
}

/** How many requests there were and the share that failed, which a chart cannot be read for. */
export function totals(traffic: Buckets) {
  const { total, failed } = failures(traffic);
  return total
    ? t("overview.chart.total", { total, share: percent(failed, total) })
    : t("overview.chart.none");
}
