// The four prices of a model, in the dialog of a model's price and in a key group's form.
import { Grid } from "@astryxdesign/core/Grid";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { t } from "../lib/i18n.ts";
import { emptyField, priceFields, type PriceDraft, type PriceField } from "../lib/ownPrices.ts";
import { CURRENCY } from "../lib/usd.ts";
import { layout } from "../themes/site/layout.ts";

const labels: Record<PriceField, () => string> = {
  input: () => t("usage.cost.input"),
  output: () => t("usage.cost.output"),
  "cache-read": () => t("models.price.cacheRead"),
  "cache-write": () => t("models.price.cacheWrite"),
};

/** What was typed, with its thousands apart and every decimal. */
const grouped = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 20 });

export function PriceFields({
  price,
  under,
  wrong,
  isRequired = false,
  onChange,
  onEnter,
}: {
  price: PriceDraft;
  /** What names a price for the empty fields; undefined where that is no single price. */
  under: Partial<Record<PriceField, number>> | undefined;
  /** The fields that hold no price. */
  wrong: readonly PriceField[];
  /** Nothing was entered where something must be: the first field says so. */
  isRequired?: boolean;
  onChange: (price: PriceDraft) => void;
  onEnter: () => void;
}) {
  const problemOf = (field: PriceField) => {
    if (wrong.includes(field)) return t("models.price.invalid");
    return isRequired && field === "input" ? t("models.price.required") : undefined;
  };
  const placeholderOf = (field: PriceField) => {
    if (!under) return t("models.price.list");
    const amount = emptyField(field, under, price.input);
    if (amount !== undefined) return grouped(amount);
    return field.startsWith("cache") ? t("models.price.sameAsInput") : t("usage.cost.noPrice");
  };
  return (
    <Grid columns={{ minWidth: layout.limitFieldMin, max: 2 }} gap={3}>
      {priceFields.map((field) => {
        const message = problemOf(field);
        return (
          <NumberInput
            key={field}
            label={labels[field]()}
            units={CURRENCY}
            // No min: the field would swap what was typed for the nearest value.
            hasClear
            width="100%"
            isWheelEnabled={false}
            formatValue={grouped}
            placeholder={placeholderOf(field)}
            value={price[field]}
            status={message ? { type: "error", message } : undefined}
            onChange={(amount: number | null) => onChange({ ...price, [field]: amount })}
            onEnter={onEnter}
          />
        );
      })}
    </Grid>
  );
}
