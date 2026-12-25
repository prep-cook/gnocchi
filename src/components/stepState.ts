import type { KeyStep, Step } from "../lib/triage.ts";
import type { State } from "./Titled.tsx";

/** The icon and colour each step takes. */
export const stepState: Record<Step | KeyStep, State> = {
  act: "attention",
  wait: "waiting",
  low: "ready",
  serving: "ready",
  partly: "info",
  unknown: "info",
  off: "off",
};
