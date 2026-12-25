import { Tooltip } from "@astryxdesign/core/Tooltip";
import type { Row } from "../lib/accountRows.ts";
import { t } from "../lib/i18n.ts";
import { stepOf } from "../lib/triage.ts";
import { resetLine, stateHint, stateLine } from "./accountWords.ts";
import { stepState } from "./stepState.ts";
import { StateText } from "./Titled.tsx";

/**
 * An account's state on one line; the exact time and the upstream's own words are in the tooltip.
 * A ready account says how many of its models cool; `cooling` is how much of that the line has
 * room for, and what it leaves out is in the tooltip.
 * `hasReset`: with when a low quota comes back, where no quota column says it.
 */
export function AccountState({
  row,
  now,
  cooling = "whole",
  hasReset = false,
}: {
  row: Row;
  now: number;
  cooling?: "whole" | "short" | "tooltip";
  hasReset?: boolean;
}) {
  const { state, modelsCooling: count } = row.view.state;
  const whole = state === "ready" && count ? t("accounts.state.readyCooling", { count }) : "";
  const words = {
    whole,
    short: whole && t("accounts.state.readyCoolingShort", { count: count ?? 0 }),
    tooltip: "",
  };
  const word = words[cooling] || stateLine(row.view, now);
  const rest = cooling === "whole" ? "" : whole;
  const hint = [rest, stateHint(row.view, row.account, now)].filter(Boolean).join(" · ");
  const line = [word, hasReset && resetLine(row.view, now)];
  return (
    <Tooltip content={hint} isEnabled={!!hint} hasHoverIndication={false}>
      <StateText state={stepState[stepOf(row.view)]}>{line.filter(Boolean).join(" · ")}</StateText>
    </Tooltip>
  );
}
