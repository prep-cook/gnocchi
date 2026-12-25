import { Tooltip } from "@astryxdesign/core/Tooltip";
import type { Row } from "../lib/accountRows.ts";
import { stepOf } from "../lib/triage.ts";
import { stateHint, stateLine } from "./accountWords.ts";
import { stepState } from "./stepState.ts";
import { StateText } from "./Titled.tsx";

/** An account's state on one line; the exact time and the upstream's own words are in the tooltip. */
export function AccountState({ row, now }: { row: Row; now: number }) {
  const hint = stateHint(row.view, row.account, now);
  return (
    <Tooltip content={hint} isEnabled={!!hint} hasHoverIndication={false}>
      <StateText state={stepState[stepOf(row.view)]}>{stateLine(row.view, now)}</StateText>
    </Tooltip>
  );
}
