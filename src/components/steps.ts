// The groups of lib/triage.ts as the pages write and draw them, in the current language.
import type { IconProps } from "@astryxdesign/core/Icon";
import { t } from "../lib/i18n.ts";
import { stepLook, type KeyStep, type ModelStep, type Step } from "../lib/triage.ts";
import { icons } from "./icons.ts";

export type AnyStep = Step | KeyStep | ModelStep;

const names: Record<AnyStep, () => string> = {
  act: () => t("triage.step.act"),
  wait: () => t("triage.step.wait"),
  low: () => t("triage.step.low"),
  partly: () => t("triage.step.partly"),
  serving: () => t("triage.step.serving"),
  unknown: () => t("triage.step.unknown"),
  off: () => t("triage.step.off"),
  down: () => t("models.step.down"),
  available: () => t("models.row.available"),
  partlyExcluded: () => t("models.row.partlyExcluded"),
  excluded: () => t("models.row.excluded"),
  unlisted: () => t("models.step.unlisted"),
  unconnected: () => t("models.step.unconnected"),
};
export const stepName = (step: AnyStep) => names[step]();

const colors = {
  failing: "error",
  cooling: "warning",
  ready: "success",
  disabled: "secondary",
} as const satisfies Record<(typeof stepLook)[AnyStep]["status"], IconProps["color"]>;

/** The group's icon in its colour, as props of Icon. */
export function stepIcon(step: AnyStep) {
  const { icon, status } = stepLook[step];
  return { icon: icons[icon], color: colors[status] };
}
