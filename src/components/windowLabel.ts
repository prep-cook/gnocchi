import { t } from "../lib/i18n.ts";
import type { WindowLabel } from "../lib/quotaWindows.ts";
import { span } from "../lib/time.ts";

/** A window's title in the current language; Kimi titles are the server's own text. */
export function windowLabel(label: WindowLabel): string {
  if ("text" in label) return label.text;
  switch (label.name) {
    case "session":
      return t("app.quota.session");
    case "weekAll":
      return t("app.quota.weekAll");
    case "weekModel":
      return t("app.quota.weekModel", { model: label.model });
    case "otherLimit":
      return t("app.quota.otherLimit");
    case "extraUsage":
      return t("app.quota.extraUsage");
    case "fiveHourLimit":
      return t("app.quota.fiveHourLimit");
    case "weeklyLimit":
      return t("app.quota.weeklyLimit");
    case "lengthLimit":
      return t("app.quota.lengthLimit", { length: span(label.seconds * 1000) });
    case "primaryLimit":
      return t("app.quota.primaryLimit");
    case "secondaryLimit":
      return t("app.quota.secondaryLimit");
    case "daily":
      return t("app.quota.daily");
    case "weekly":
      return t("app.quota.weekly");
  }
}
