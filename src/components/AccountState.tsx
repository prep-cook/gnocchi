import { memo } from "react";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import type { Row } from "../lib/accountRows.ts";
import { t } from "../lib/i18n.ts";
import { stepOf } from "../lib/triage.ts";
import { resetLine, stateHint, stateLine } from "./accountWords.ts";
import { stepState } from "./stepState.ts";
import { StateText, type State } from "./Titled.tsx";

type LineProps = { state: State; line: string; hint: string; isOneLine: boolean };

/** Apart from the clock, whose tick changes the words of few rows. */
export const StateLine = memo(function StateLine({ state, line, hint, isOneLine }: LineProps) {
  return (
    <Tooltip content={hint} isEnabled={!!hint} hasHoverIndication={false}>
      <StateText state={state} isOneLine={isOneLine}>
        {line}
      </StateText>
    </Tooltip>
  );
});

/**
 * An account's state on one line; the exact time and the upstream's own words are in the tooltip.
 * A ready account says how many of its models cool; `cooling` is how much of that the line has
 * room for, and what it leaves out is in the tooltip.
 * `isInRow`: a table's one line, cut where it does not fit, with when a low quota comes back unless
 * the line already says what the account waits for; the tooltip then has it.
 */
export function AccountState({
  row,
  now,
  cooling = "whole",
  isInRow = false,
}: {
  row: Row;
  now: number;
  cooling?: "whole" | "short" | "tooltip";
  isInRow?: boolean;
}) {
  const { state, modelsCooling: count } = row.view.state;
  const whole = state === "ready" && count ? t("accounts.state.readyCooling", { count }) : "";
  const words = {
    whole,
    short: whole && t("accounts.state.readyCoolingShort", { count: count ?? 0 }),
    tooltip: "",
  };
  const word = words[cooling] || stateLine(row.view, now);
  const { until } = row.view.state;
  const reset = isInRow ? resetLine(row.view, now) : "";
  const isTaken = !!whole || state === "signIn" || (!!until && until > now);
  const rest = cooling === "whole" ? "" : whole;
  const hint = [rest, isTaken ? reset : "", stateHint(row.view, row.account, now)]
    .filter(Boolean)
    .join(" · ");
  const line = [word, isTaken ? "" : reset];
  return (
    <StateLine
      state={stepState[stepOf(row.view)]}
      line={line.filter(Boolean).join(" · ")}
      hint={hint}
      isOneLine={isInRow}
    />
  );
}
