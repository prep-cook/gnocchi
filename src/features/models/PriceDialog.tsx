import { useLayoutEffect, useRef, useState } from "react";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { FormDialog } from "../../components/FormDialog.tsx";
import { ModelField } from "../../components/ModelsField.tsx";
import { PriceFields } from "../../components/PriceFields.tsx";
import type { ModelPrice } from "../../lib/api/modelPrices.ts";
import { t } from "../../lib/i18n.ts";
import {
  covers,
  draftOfPrice,
  entryFor,
  entryOfPrice,
  isEmptyPrice,
  priceUnder,
  withoutPrice,
  wrongPrices,
  type PriceEntry,
} from "../../lib/ownPrices.ts";
import { roles } from "../../themes/site/roles.ts";

type Entries = readonly PriceEntry[];

type Props = {
  /** The provider's own name of the model that the form opens on. */
  model: string;
  stored: Entries;
  prices: readonly ModelPrice[];
  busy: boolean;
  /** Writes the entry over `shown`, in place of the one of `model`; see `priceWrites`. */
  save: (shown: Entries, entry: PriceEntry, from: string) => Promise<Entries | undefined>;
  /** Takes the entry for `match` out of `shown`. */
  remove: (shown: Entries, match: string) => Promise<Entries | undefined>;
  onClose: () => void;
};

/** What the form holds, and what keeps it from being saved. */
function usePriceDraft({ model, stored: read, save, remove, onClose, busy }: Props) {
  // Kept from the opening, so that a price that changes meanwhile is not written over unseen.
  const [stored, setStored] = useState(read);
  const [draft, setDraft] = useState({
    match: model,
    price: draftOfPrice(entryFor(stored, model)),
  });
  const [isChecked, setChecked] = useState(false);
  const [isRemoving, setRemoving] = useState(false);
  // On Enter a number field hands over its value and submits in one event, before the next render.
  const latest = useRef(draft);
  useLayoutEffect(() => {
    latest.current = draft;
  }, [draft]);
  const change = (changes: Partial<typeof draft>) => {
    latest.current = { ...latest.current, ...changes };
    setDraft(latest.current);
    setChecked(false);
  };
  const settle = (left: Entries | undefined) => (left ? setStored(left) : onClose());
  const takeOut = async (match: string) => {
    if (busy) return;
    setRemoving(true);
    const left = await remove(stored, match);
    setRemoving(false);
    settle(left);
  };
  const submit = async () => {
    const { match, price } = latest.current;
    if (busy) return;
    // With no price of its own the model has the list's again.
    if (entryFor(stored, match) && isEmptyPrice(price)) return takeOut(match);
    if (!match.trim() || isEmptyPrice(price) || wrongPrices(price).length) return setChecked(true);
    settle(await save(stored, entryOfPrice(match, price), model));
  };
  const uncheck = () => setChecked(false);
  const actions = { change, uncheck, takeOut, submit: () => void submit() };
  return { ...draft, ...actions, stored, isChecked, isRemoving };
}

/** The own price of a model, or of every model a pattern names. Mounted only while open. */
export function PriceDialog(props: Props) {
  const { prices, busy, onClose } = props;
  const form = usePriceDraft(props);
  const { stored, match, price, change, isChecked } = form;
  const own = entryFor(stored, match);
  const others = withoutPrice(stored, match);
  const covering = own ? [] : others.filter((entry) => covers(entry.match, match));
  const pattern = covering.at(-1)?.match;
  const names = [...stored.map((entry) => entry.match), ...prices.map((each) => each.model)];
  return (
    <FormDialog
      title={t("models.row.setPrice")}
      submitLabel={t("models.price.submit")}
      busy={busy}
      second={
        own && {
          label: t("models.price.useList"),
          isBusy: form.isRemoving,
          onPress: () => void form.takeOut(match),
        }
      }
      onSubmit={form.submit}
      onClose={onClose}
    >
      {/* A number is handed over once its field is left. The message goes as soon as one is typed:
          gone only then, it would move the button from under the press that left the field. */}
      <FormLayout onInput={form.uncheck}>
        <ModelField
          label={t("models.col.model")}
          description={
            pattern ? t("models.price.under", { pattern }) : t("models.price.patternHint")
          }
          served={names}
          model={match}
          onChange={(next) => {
            const found = entryFor(stored, next);
            change({ match: next, ...(found && { price: draftOfPrice(found) }) });
          }}
          status={
            isChecked && !match.trim()
              ? { type: "error", message: t("models.add.modelRequired") }
              : undefined
          }
        />
        <Text type={roles.textType.supporting} color="secondary">
          {t("models.price.hint")}
        </Text>
        <PriceFields
          price={price}
          under={priceUnder(match, prices, others)}
          wrong={isChecked ? wrongPrices(price) : []}
          isRequired={isChecked && isEmptyPrice(price)}
          onChange={(next) => change({ price: next })}
          onEnter={form.submit}
        />
      </FormLayout>
    </FormDialog>
  );
}
