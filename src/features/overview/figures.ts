// The four figures from what has been read; a figure is null while its read has given no answer, or
// no history to count.
import type { Row } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import type { Entry } from "../../lib/providerGroups.ts";
import { logsHref } from "../../lib/logsHref.ts";
import { failures, periodMinutes, type Traffic } from "../../lib/traffic.ts";
import { icons } from "../../components/icons.ts";
import type { Figure } from "./Figures.tsx";
import { accountsOf, keyGroupsOf, needsOperator } from "./summary.ts";

/**
 * How many accounts can serve. A setup with API keys only has none to count, so its key groups are
 * counted, and the second line says so.
 */
function readyFigure(rows: Row[] | null, entries: Entry[] | undefined) {
  // No accounts may mean API keys only, which the unread configuration would say.
  if (!rows || (!rows.length && !entries)) return { value: null, note: null };
  if (!rows.length && entries?.length) {
    const { ready, total, providers } = keyGroupsOf(entries);
    return {
      value: ready === null ? null : `${ready} / ${total}`,
      note: t("overview.figures.keyGroups", { count: providers }),
    };
  }
  const { ready, total, providers } = accountsOf(rows);
  return {
    value: `${ready} / ${total}`,
    note: t("overview.figures.providers", { count: providers }),
  };
}

function accountFigures(rows: Row[] | null, entries: Entry[] | undefined): Figure[] {
  const needs = rows && entries ? needsOperator(rows, entries) : null;
  return [
    {
      label: t("overview.figures.ready"),
      ...readyFigure(rows, entries),
      href: "#accounts",
      icon: icons.accounts,
    },
    {
      label: t("overview.figures.attention"),
      value: needs && t("overview.figures.count", { n: needs.accounts + needs.keys }),
      note: needs && t("overview.figures.attentionNote", needs),
      href: "#attention",
      icon: icons.attention,
    },
  ];
}

/** `traffic` undefined: neither read of it has answered; null or empty: no history is reported. */
function trafficFigures(traffic: Traffic | null | undefined): Figure[] {
  const sums = traffic && periodMinutes(traffic) ? failures(traffic) : null;
  return [
    {
      label: t("overview.figures.requests"),
      value: sums && t("overview.figures.count", { n: sums.total }),
      note: t("overview.figures.window"),
      href: "#activity",
      icon: icons.requests,
    },
    {
      label: t("overview.figures.failureRate"),
      value: sums && sums.share !== null ? t("overview.figures.percent", { n: sums.share }) : null,
      note: sums && t("overview.figures.failed", { count: sums.failed }),
      href: logsHref({ tab: "errors" }),
      icon: icons.failed,
    },
  ];
}

/** `rows` null: the accounts did not load. */
export const figuresOf = (
  rows: Row[] | null,
  entries: Entry[] | undefined,
  traffic: Traffic | null | undefined,
): Figure[] => [...accountFigures(rows, entries), ...trafficFigures(traffic)];
