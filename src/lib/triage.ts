// What an account, a provider key group or a model asks of the operator: the one mapping from its
// state to its group, for every page that counts or lists them.
import { LOW_FROM, type AccountRow } from "./credentials.ts";
import type { Show as KeyShow } from "./providerGroups.ts";

/**
 * act: only a person can bring it back; wait: it comes back by itself; low: it serves, with a
 * window at LOW_FROM or more; serving; off: switched off by the operator.
 */
export type Step = "act" | "wait" | "low" | "serving" | "off";

/** A state this dashboard does not know may need a person, so it asks for one. */
export function stepOf(v: Pick<AccountRow, "low" | "state">): Step {
  if (v.low) return "low";
  switch (v.state.state) {
    case "ready":
      return "serving";
    case "limited":
    case "cooling":
      return "wait";
    case "disabled":
      return "off";
    default:
      return "act";
  }
}

/**
 * wait: every key cools down; partly: it serves, but some of its keys fail; unknown: no usage report
 * says what it does.
 */
export type KeyStep = "act" | "wait" | "partly" | "serving" | "unknown" | "off";

const keyStep: Record<KeyShow, KeyStep> = {
  noKeys: "act",
  noModels: "act",
  failing: "act",
  cooling: "wait",
  errors: "serving",
  someFailing: "partly",
  ready: "serving",
  unknown: "unknown",
  disabled: "off",
};
export const keyStepOf = (show: KeyShow) => keyStep[show];

/**
 * The groups of the model list, in its order. down: nothing can serve it now; partlyExcluded: some
 * accounts or keys serve it all the same; excluded: the operator hid it everywhere; unlisted: the
 * operator's keys serve other models only; unconnected: its provider has no account or key. The
 * last three ask nothing of the operator.
 */
export const modelSteps = [
  "down",
  "available",
  "partlyExcluded",
  "excluded",
  "unlisted",
  "unconnected",
] as const;
export type ModelStep = (typeof modelSteps)[number];

/** A quota bar's colour: the low group's from LOW_FROM up, red once the window is used up. */
export function barVariant(used: number) {
  if (used >= 100) return "error";
  return used >= LOW_FROM ? "warning" : "neutral";
}
