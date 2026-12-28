// The fields of a key's limits, the same in the add and the edit dialog.
import { useEffect, useId, useRef, useState } from "react";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Field as Labelled } from "@astryxdesign/core/Field";
import { Grid } from "@astryxdesign/core/Grid";
import { VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { useServedModelNames } from "../../app/useServedModelNames.ts";
import { ModelsField } from "../../components/ModelsField.tsx";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { UnitField } from "../../components/UnitField.tsx";
import type { Counted, Reset } from "../../lib/api/keyLimit.ts";
import { t } from "../../lib/i18n.ts";
import { dayOf } from "../../lib/keyWords.ts";
import { CURRENCY } from "../../lib/usd.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { limitIn, resets, spans, type Field, type LimitDraft } from "./limits.ts";
import { statusAt, type Problem } from "./refusal.ts";
import { tokenUnits, type TokenAmount } from "./tokenUnits.ts";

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
  onChange: (changes: Partial<LimitDraft>) => void;
  /** Whether the field shows text that is no number, of which `onChange` hears nothing. */
  onUnread: (field: Field, isUnread: boolean) => void;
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
      onChange={(date) => onChange({ date: date ?? "" })}
    />
  );
}

/** A line under a field, which wraps where the field is narrow. */
const Hint = ({ children }: { children: string }) => (
  <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers>
    {children}
  </Text>
);

/** What was typed, with its thousands apart and every decimal. */
const grouped = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 20 });

/** What every number of the form shares: no value is no limit, and a refusal takes the focus. */
function useNumberField({ problem, onUnread }: Fields, field: Field) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (problem?.field === field) ref.current?.focus();
  }, [problem, field]);
  return {
    ref,
    status: statusAt(problem, field),
    placeholder: t("keys.limit.none"),
    hasClear: true as const,
    width: "100%" as const,
    formatValue: grouped,
    onEntryErrorChange: (error: unknown) => onUnread(field, error !== null),
  };
}

type CountProps = {
  form: Fields;
  field: "limit" | "concurrent" | "perMinute";
  label: string;
  units: string;
  value: number | null;
  onChange: (value: number | null) => void;
};

// No min or isIntegerOnly: the field would swap what was typed for the nearest value.
const CountField = ({ form, field, ...props }: CountProps) => (
  <NumberInput {...props} {...useNumberField(form, field)} />
);

/** The draft holds the number with its unit, so that both stay while the field is away. */
const asTyped = (amount: TokenAmount) => amount;

const TokenField = ({ form, label }: { form: Fields; label: string }) => (
  <UnitField
    label={label}
    units={tokenUnits.map((unit) => ({ value: unit, label: unit }))}
    read={asTyped}
    write={asTyped}
    value={form.draft.tokens}
    onChange={(tokens) => form.onChange({ tokens })}
    {...useNumberField(form, "limit")}
  />
);

/** What limits the key's requests: the models they may name, and how many there may be. */
function RequestFields(form: Fields) {
  const { draft, problem, onChange } = form;
  return (
    <>
      <ModelsField
        label={t("keys.limits.models")}
        description={t("keys.limits.modelsHint")}
        placeholder={t("keys.limit.none")}
        served={useServedModelNames()}
        models={draft.models}
        status={statusAt(problem, "models")}
        onChange={(models) => onChange({ models })}
      />
      <Grid columns={{ minWidth: layout.limitFieldMin, max: 2 }} gap={3}>
        <CountField
          form={form}
          field="concurrent"
          label={t("keys.limits.concurrent")}
          units={t("keys.limits.concurrentUnit")}
          value={draft.concurrent}
          onChange={(concurrent) => onChange({ concurrent })}
        />
        <CountField
          form={form}
          field="perMinute"
          label={t("keys.limits.perMinute")}
          units={t("keys.limits.perMinuteUnit")}
          value={draft.perMinute}
          onChange={(perMinute) => onChange({ perMinute })}
        />
      </Grid>
    </>
  );
}

/** What the limit counts, and the one number that belongs to it. */
function AmountFields(form: Fields) {
  const { draft, onChange, onUnread } = form;
  const id = useId();
  const countedBy = t("keys.limits.countedBy");
  const label = t("keys.limits.amount");
  return (
    <>
      <Labelled label={countedBy} inputID={id} isGroupLabel>
        <SegmentedControl
          label={countedBy}
          value={draft.counted}
          onChange={(counted) => {
            onChange({ counted: counted as Counted });
            // The field goes, and with it the text that was no number.
            onUnread("limit", false);
          }}
        >
          <SegmentedControlItem value="tokens" label={t("keys.limits.byTokens")} />
          <SegmentedControlItem value="usd" label={t("keys.limits.byCost")} />
        </SegmentedControl>
      </Labelled>
      {draft.counted === "tokens" ? (
        <TokenField form={form} label={label} />
      ) : (
        <VStack gap={1}>
          <CountField
            form={form}
            field="limit"
            label={label}
            units={CURRENCY}
            value={draft.usd}
            onChange={(usd) => onChange({ usd })}
          />
          <Hint>{t("keys.limits.costHint")}</Hint>
        </VStack>
      )}
    </>
  );
}

/** The limits as a section of a dialog. `count` says when the stored count starts anew. */
export function LimitFields({ count, ...form }: Fields & { count?: string }) {
  const { draft, problem, onChange } = form;
  return (
    <PanelBlock title={t("keys.limits.title")}>
      <VStack gap={3}>
        <AmountFields {...form} />
        <Grid columns={{ minWidth: layout.limitFieldMin, max: 2 }} gap={3}>
          <VStack gap={1}>
            <Selector
              label={t("keys.limits.reset")}
              width="100%"
              isDisabled={limitIn(draft) === null}
              status={statusAt(problem, "reset")}
              options={resets.map((value) => ({ value, label: periods[value]() }))}
              value={draft.reset}
              onChange={(reset) => onChange({ reset: reset as Reset })}
            />
            {count && <Hint>{count}</Hint>}
          </VStack>
          <Selector
            label={t("keys.limits.expiry")}
            width="100%"
            status={draft.span === "date" ? undefined : statusAt(problem, "expiry")}
            options={spans.map((value) => ({ value, label: spanWords(value) }))}
            value={draft.span}
            onChange={(span) => onChange({ span: span as LimitDraft["span"] })}
          />
        </Grid>
        {draft.span === "date" && <ExpiryDate {...form} />}
        <RequestFields {...form} />
      </VStack>
    </PanelBlock>
  );
}
