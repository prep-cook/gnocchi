// The four figures from what has been read; a figure is null while its read has given no answer.
import type { Row } from "../../lib/accountRows.ts";
import type { Buckets } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import type { Entry } from "../../lib/providerGroups.ts";
import { logsHref } from "../../lib/logsHref.ts";
import { failures } from "../../lib/traffic.ts";
import { icons } from "../../components/icons.ts";
import type { Figure } from "./Figures.tsx";
import { accountsOf, needsOperator } from "./summary.ts";

const NO_BUCKETS: Buckets = { total: [], failed: [] };

function accountFigures(rows: Row[] | null, entries: Entry[] | undefined): Figure[] {
  const accounts = rows && accountsOf(rows);
  const needs = rows && entries ? needsOperator(rows, entries) : null;
  return [
    {
      label: t("overview.figures.ready"),
      value: accounts && `${accounts.ready} / ${accounts.total}`,
      note: accounts && t("overview.figures.providers", { count: accounts.providers }),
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

/** `traffic` undefined: neither read of it has answered; null: no history is reported. */
function trafficFigures(traffic: Buckets | null | undefined): Figure[] {
  const sums = traffic === undefined ? null : failures(traffic ?? NO_BUCKETS);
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
  traffic: Buckets | null | undefined,
): Figure[] => [...accountFigures(rows, entries), ...trafficFigures(traffic)];
