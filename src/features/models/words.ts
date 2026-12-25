// A model's group and the reason it cannot be used, in words.
import { list, t } from "../../lib/i18n.ts";
import type { ModelStep } from "../../lib/triage.ts";
import { modelStepOf, type Down, type ModelRow } from "./modelConfig.ts";

const names: Record<ModelStep, () => string> = {
  down: () => t("models.step.down"),
  available: () => t("models.row.available"),
  partlyExcluded: () => t("models.row.partlyExcluded"),
  excluded: () => t("models.row.excluded"),
  unlisted: () => t("models.step.unlisted"),
  unconnected: () => t("models.step.unconnected"),
};
export const stepName = (step: ModelStep) => names[step]();

export const groupOf = (row: ModelRow) => stepName(modelStepOf(row));

const downReasons: Partial<Record<Down["why"], () => string>> = {
  act: () => t("models.down.act"),
  wait: () => t("models.down.wait"),
  off: () => t("models.down.off"),
};

/** The reason in a row: what stops the model, else the name of its group. */
export function reasonOf(row: ModelRow) {
  const step = modelStepOf(row);
  if (step === "excluded") return t("models.reason.excluded", { pattern: row.excludedBy ?? "" });
  return (step === "down" && row.down && downReasons[row.down.why]?.()) || stepName(step);
}

/** The reason in the details, which also name what still serves a partly excluded model. */
export function detailReasonOf(row: ModelRow) {
  if (modelStepOf(row) !== "partlyExcluded") return reasonOf(row);
  const sources = [...(row.servedBy ?? []), ...(row.isPartial ? [t("models.panel.some")] : [])];
  return t("models.panel.partlyExcludedBy", {
    pattern: row.excludedBy ?? "",
    sources: list(sources),
  });
}
