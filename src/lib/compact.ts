import { currentLocale } from "./i18n.ts";

/**
 * A count made short, with a space before a Chinese unit: "120 萬". Three digits, or all those
 * before the point: "7.96 億", "49.5 萬", "2,436 萬".
 */
export function compact(count: number) {
  const locale = currentLocale();
  const parts = new Intl.NumberFormat(locale, {
    notation: "compact",
    useGrouping: true,
    maximumSignificantDigits: 3,
    maximumFractionDigits: 0,
    roundingPriority: "morePrecision",
  }).formatToParts(count);
  const space = locale.startsWith("zh") ? " " : "";
  return parts.map(({ type, value }) => (type === "compact" ? space + value : value)).join("");
}
