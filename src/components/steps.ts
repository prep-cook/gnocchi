// The groups of lib/triage.ts as the pages write and draw them, in the current language.
import type { IconProps } from "@astryxdesign/core/Icon";
import { t } from "../lib/i18n.ts";
import { stepLook, type Step } from "../lib/triage.ts";
import { icons } from "./icons.ts";

const names: Record<Step, () => string> = {
  act: () => t("triage.step.act"),
  wait: () => t("triage.step.wait"),
  low: () => t("triage.step.low"),
  serving: () => t("triage.step.serving"),
  off: () => t("triage.step.off"),
};
export const stepName = (step: Step) => names[step]();

const colors = {
  failing: "error",
  cooling: "warning",
  ready: "success",
  disabled: "secondary",
} as const satisfies Record<(typeof stepLook)[Step]["status"], IconProps["color"]>;

/** The group's icon in its colour, as props of Icon. */
export function stepIcon(step: Step) {
  const { icon, status } = stepLook[step];
  return { icon: icons[icon], color: colors[status] };
}
