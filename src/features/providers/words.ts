// The words for a group's state, in the current language.
import { sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import type { Status } from "../../themes/site/index.ts";
import { failingKeys, showOf, type Entry, type Show } from "../../lib/providerGroups.ts";
import { keyStepOf, stepLook } from "../../lib/triage.ts";

/** The status filter's name for `show`. */
export const showWord = (show: Show) =>
  ({
    ready: () => t("providers.status.serving"),
    unknown: () => t("triage.step.unknown"),
    someFailing: () => t("providers.filters.someFailing"),
    failing: () => t("providers.status.failing"),
    errors: () => t("providers.status.errors"),
    noModels: () => t("providers.status.noModels"),
    noKeys: () => t("providers.status.noKeys"),
    disabled: () => t("providers.status.disabled"),
  })[show]();

/** The lamp and the word beside it. */
export function statusOf(entry: Entry): { status: Status; label: string } {
  const show = showOf(entry);
  return { status: stepLook[keyStepOf(show)].status, label: showWord(show) };
}

/** What the state rests on, or what follows from it; "" when the state says it all. */
export function reasonOf(entry: Entry) {
  switch (showOf(entry)) {
    case "noKeys":
    case "noModels":
      return t("providers.reason.unused");
    case "unknown":
      return t("providers.reason.unknown");
    case "failing":
    case "errors":
    case "someFailing": {
      const { total, failed } = entry.traffic ?? { total: [], failed: [] };
      return t("providers.reason.failed", { failed: sum(failed), total: sum(total) });
    }
    default:
      return "";
  }
}

/** How many keys the group has, and how many of them are failing; "" for the second without any. */
export function keyWords(entry: Entry): [string, string] {
  const failing = failingKeys(entry);
  return [
    t("providers.table.keys", { count: entry.keys.length }),
    failing ? t("providers.table.failing", { count: failing }) : "",
  ];
}
