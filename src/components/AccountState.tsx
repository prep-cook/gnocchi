import { Tooltip } from "@astryxdesign/core/Tooltip";
import type { Row } from "../lib/accountRows.ts";
import { stepOf } from "../lib/triage.ts";
import { resetLine, stateHint, stateLine } from "./accountWords.ts";
import { stepState } from "./stepState.ts";
import { StateText } from "./Titled.tsx";

/**
 * An account's state on one line; the exact time and the upstream's own words are in the tooltip.
 * `hasReset`: with when a low quota comes back, where no quota column says it.
 */
export function AccountState({
  row,
  now,
  hasReset = false,
}: {
  row: Row;
  now: number;
  hasReset?: boolean;
}) {
  const hint = stateHint(row.view, row.account, now);
  const line = [stateLine(row.view, now), hasReset && resetLine(row.view, now)];
  return (
    <Tooltip content={hint} isEnabled={!!hint} hasHoverIndication={false}>
      <StateText state={stepState[stepOf(row.view)]}>{line.filter(Boolean).join(" · ")}</StateText>
    </Tooltip>
  );
}
