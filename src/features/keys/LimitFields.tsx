// The fields of a key's limits, the same in the add and the edit dialog.
import { useState } from "react";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Grid } from "@astryxdesign/core/Grid";
import { VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import type { Reset } from "../../lib/api/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { Quiet } from "./cells.tsx";
import { dayOf, resets, spans, type LimitDraft } from "./limits.ts";
import { statusAt, type Problem } from "./refusal.ts";

const periods: Record<Reset, () => string> = {
  never: () => t("keys.period.never"),
  day: () => t("keys.period.day"),
  week: () => t("keys.period.week"),
  month: () => t("keys.period.month"),
};

function spanWords(span: LimitDraft["span"]) {
  if (span === "never") return t("keys.expiry.never");
  return span === "date" ? t("keys.expiry.date") : t("keys.expiry.in", { days: Number(span) });
}

type Fields = {
  draft: LimitDraft;
  problem: Problem | null;
  onChange: (draft: LimitDraft) => void;
};

function ExpiryDate({ draft, problem, onChange }: Fields) {
  const [today] = useState(() => dayOf(Date.now()));
  // A key that has expired keeps its day until another is picked.
  const min = draft.date && draft.date < today ? draft.date : today;
  return (
    <DateInput
      label={t("keys.limits.date")}
      width="100%"
      min={min as ISODateString}
      value={(draft.date || undefined) as ISODateString | undefined}
      status={statusAt(problem, "expiry")}
      onChange={(date) => onChange({ ...draft, date: date ?? "" })}
    />
  );
}

/** The limits as a section of a dialog. `nextReset` says when the stored count starts anew. */
export function LimitFields({
  draft,
  problem,
  nextReset,
  onChange,
}: Fields & { nextReset?: string }) {
  return (
    <PanelBlock title={t("keys.limits.title")}>
      <VStack gap={3}>
        <NumberInput
          label={t("keys.limits.tokens")}
          placeholder={t("keys.limit.none")}
          units={t("keys.limits.unit")}
          // No min or isIntegerOnly: the field would swap what was typed for the nearest value.
          hasClear
          width="100%"
          formatValue={(value) => value.toLocaleString("en-US")}
          value={draft.tokens}
          status={statusAt(problem, "tokens")}
          onChange={(tokens: number | null) => onChange({ ...draft, tokens })}
        />
        <Grid columns={{ minWidth: layout.limitFieldMin, max: 2 }} gap={3}>
          <VStack gap={1}>
            <Selector
              label={t("keys.limits.reset")}
              width="100%"
              isDisabled={draft.tokens === null}
              status={statusAt(problem, "reset")}
              options={resets.map((value) => ({ value, label: periods[value]() }))}
              value={draft.reset}
              onChange={(reset) => onChange({ ...draft, reset: reset as Reset })}
            />
            {nextReset && <Quiet>{nextReset}</Quiet>}
          </VStack>
          <Selector
            label={t("keys.limits.expiry")}
            width="100%"
            status={draft.span === "date" ? undefined : statusAt(problem, "expiry")}
            options={spans.map((value) => ({ value, label: spanWords(value) }))}
            value={draft.span}
            onChange={(span) => onChange({ ...draft, span: span as LimitDraft["span"] })}
          />
        </Grid>
        {draft.span === "date" && (
          <ExpiryDate draft={draft} problem={problem} onChange={onChange} />
        )}
      </VStack>
    </PanelBlock>
  );
}
