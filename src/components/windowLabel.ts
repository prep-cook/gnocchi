import { t } from "../lib/i18n.ts";
import type { Window, WindowLabel } from "../lib/quotaWindows.ts";
import { span } from "../lib/time.ts";

/** What a group of windows is a limit of; "" where that is the whole account. */
export function groupLabel(group: Window["group"] = ""): string {
  if (typeof group === "string") return group;
  switch (group.name) {
    case "codeReview":
      return t("app.quota.codeReview");
    case "geminiModels":
      return t("app.quota.geminiModels");
    case "claudeGptModels":
      return t("app.quota.claudeGptModels");
  }
}

/** A window's title in the current language; text is the provider's own. */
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
    case "monthlyLimit":
      return t("app.quota.monthlyLimit");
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
