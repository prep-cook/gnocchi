// What a key group's models cost, in the form that edits the group.
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Text } from "@astryxdesign/core/Text";
import { useConfig, useModelPrices } from "../../app/serverQueries.ts";
import { icons } from "../../components/icons.ts";
import { ModelField } from "../../components/ModelsField.tsx";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { PriceFields } from "../../components/PriceFields.tsx";
import {
  MAX_MULTIPLIER,
  newPriceLine,
  NO_MULTIPLIER,
  priceUnderLine,
  type GroupPrices,
  type GroupPricesErrors,
  type PriceLine,
} from "../../lib/groupPrices.ts";
import { t } from "../../lib/i18n.ts";
import { ownPrices } from "../../lib/ownPrices.ts";
import { roles } from "../../themes/site/roles.ts";

const status = (message: string | false | undefined) =>
  message ? { type: "error" as const, message } : undefined;

/** What the list's prices are multiplied by. */
function MultiplierField({
  value,
  isWrong,
  onChange,
  onEnter,
}: {
  value: number | null;
  isWrong: boolean | undefined;
  onChange: (multiplier: number | null) => void;
  onEnter: () => void;
}) {
  return (
    <NumberInput
      label={t("providers.price.multiplier")}
      description={t("providers.price.multiplierHint")}
      units={t("accounts.fields.weightUnit")}
      placeholder={String(NO_MULTIPLIER)}
      // No min or max: the field would swap what was typed for the nearest value.
      hasClear
      width="100%"
      isWheelEnabled={false}
      value={value}
      status={status(isWrong && t("providers.price.multiplierInvalid", { max: MAX_MULTIPLIER }))}
      onChange={onChange}
      onEnter={onEnter}
    />
  );
}

export function GroupPriceFields({
  id,
  prices,
  errors,
  onChange,
  onEnter,
}: {
  /** The group's `@id`. */
  id: string | undefined;
  prices: GroupPrices;
  errors: GroupPricesErrors | undefined;
  onChange: (prices: GroupPrices) => void;
  onEnter: () => void;
}) {
  const own = ownPrices(useConfig().data);
  const read = useModelPrices().data?.models ?? [];
  const served = read.filter((price) => price.key_group === id);
  const { lines } = prices;
  const setLine = (at: number, changes: Partial<PriceLine>) =>
    onChange({ ...prices, lines: lines.map((l, i) => (i === at ? { ...l, ...changes } : l)) });
  return (
    <PanelBlock title={t("models.col.price")}>
      <VStack gap={3}>
        <MultiplierField
          value={prices.multiplier}
          isWrong={errors?.multiplier}
          onChange={(multiplier) => onChange({ ...prices, multiplier })}
          onEnter={onEnter}
        />
        {lines.length > 0 && (
          <Text type={roles.textType.supporting} color="secondary">
            {t("providers.price.hint")}
          </Text>
        )}
        {lines.map((line, at) => (
          <VStack key={line.row} gap={2}>
            <ModelField
              label={t("providers.price.model", { n: at + 1 })}
              served={served.map(({ model }) => model)}
              model={line.match}
              status={status(errors?.lines[at]?.match && t("models.add.modelRequired"))}
              onChange={(match) => setLine(at, { match })}
            />
            <PriceFields
              price={line.price}
              under={priceUnderLine(prices, at, served, own)}
              wrong={errors?.lines[at]?.wrong ?? []}
              isRequired={!!errors?.lines[at]?.price}
              onChange={(price) => setLine(at, { price })}
              onEnter={onEnter}
            />
            <HStack hAlign="end">
              <Button
                label={t("providers.price.remove", { n: at + 1 })}
                variant="ghost"
                onClick={() => onChange({ ...prices, lines: lines.filter((_, i) => i !== at) })}
              />
            </HStack>
          </VStack>
        ))}
        <HStack>
          <Button
            label={t("providers.price.add")}
            variant="secondary"
            icon={<Icon icon={icons.add} />}
            onClick={() => onChange({ ...prices, lines: [...lines, newPriceLine()] })}
          />
        </HStack>
      </VStack>
    </PanelBlock>
  );
}
