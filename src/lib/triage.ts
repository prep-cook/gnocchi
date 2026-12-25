// What an account, a provider key group or a model asks of the operator: the one mapping from its
// state to the group it is listed in, with that group's colour and icon, for Overview, Accounts,
// Provider keys and Models.
import { showOf, type Row, type Show } from "./accountRows.ts";
import { LOW_FROM, type AccountRow } from "./credentials.ts";
import type { Show as KeyShow } from "./providerGroups.ts";

/**
 * act: only a person can bring it back; wait: it comes back by itself; low: it serves, with a
 * window at LOW_FROM or more; serving; off: switched off by the operator. In the order they are
 * listed.
 */
export const steps = ["act", "wait", "low", "serving", "off"] as const;
export type Step = (typeof steps)[number];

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
 * The groups of the provider keys list, in its order. partly: it serves, but some of its keys
 * fail; unknown: no usage report says what it does.
 */
export const keySteps = ["act", "partly", "serving", "unknown", "off"] as const;
export type KeyStep = (typeof keySteps)[number];

const keyStep: Record<KeyShow, KeyStep> = {
  noKeys: "act",
  noModels: "act",
  failing: "act",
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

/**
 * How each group is drawn: the status that colours its icon and the lamp of every row in it, and
 * its icon by its name in components/icons.ts.
 */
export const stepLook = {
  act: { status: "failing", icon: "repair" },
  wait: { status: "cooling", icon: "waiting" },
  low: { status: "cooling", icon: "lowQuota" },
  partly: { status: "cooling", icon: "warning" },
  serving: { status: "ready", icon: "allClear" },
  unknown: { status: "disabled", icon: "unknown" },
  off: { status: "disabled", icon: "switchedOff" },
  down: { status: "failing", icon: "repair" },
  available: { status: "ready", icon: "allClear" },
  partlyExcluded: { status: "cooling", icon: "warning" },
  excluded: { status: "disabled", icon: "switchedOff" },
  unlisted: { status: "disabled", icon: "switchedOff" },
  unconnected: { status: "disabled", icon: "switchedOff" },
} as const satisfies Record<Step | KeyStep | ModelStep, { status: string; icon: string }>;

/** A quota bar's colour: the low group's from LOW_FROM up, red once the window is used up. */
export function barVariant(used: number) {
  if (used >= 100) return "error";
  return used >= LOW_FROM ? "warning" : "neutral";
}

/** Where an account is listed: its status, its group, and what orders it inside the group. */
export type Place = {
  /** The account as it was when it got this place. */
  row: Row;
  show: Show;
  step: Step;
  back: number;
  used: number;
  next: number;
};

function placeOf(row: Row): Place {
  const { view } = row;
  const step = stepOf(view);
  return {
    row,
    show: showOf(row),
    step,
    back: step === "wait" ? (view.state.until ?? Infinity) : Infinity,
    used: view.sub?.kind === "low" ? view.sub.used : 0,
    next: view.next,
  };
}

/** Each row's place by its key. The rows in `held` keep the place they had in `before`. */
export function placesOf(
  rows: Row[],
  before: ReadonlyMap<string, Place> = new Map(),
  held: readonly string[] = [],
): ReadonlyMap<string, Place> {
  return new Map(
    rows.map((r) => [r.key, (held.includes(r.id) && before.get(r.key)) || placeOf(r)]),
  );
}

/** How many accounts each group has by their state now, whatever place a list still holds. */
export function stepCounts(rows: Row[]): Record<Step, number> {
  const counts = { act: 0, wait: 0, low: 0, serving: 0, off: 0 };
  for (const { view } of rows) counts[stepOf(view)]++;
  return counts;
}

// Subtraction would make NaN of two unknown (infinite) times.
const compare = (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The rows of each group in the order of `steps`: soonest back first, then fullest first, then
 * soonest weekly reset, else as the list came.
 */
export function byStep(
  rows: Row[],
  places: ReadonlyMap<string, Place> = placesOf(rows),
): Map<Step, Row[]> {
  const groups = new Map<Step, Row[]>(steps.map((step) => [step, []]));
  const placed = rows
    .map((row) => ({ row, place: places.get(row.key) ?? placeOf(row) }))
    .sort(
      ({ place: a }, { place: b }) =>
        compare(a.back, b.back) || compare(b.used, a.used) || compare(a.next, b.next),
    );
  for (const { row, place } of placed) groups.get(place.step)?.push(row);
  return groups;
}
