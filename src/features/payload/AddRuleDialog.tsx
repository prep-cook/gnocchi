import { useState } from "react";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Selector } from "@astryxdesign/core/Selector";
import { useServedModelNames } from "../../app/useServedModelNames.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { ModelsField } from "../../components/ModelsField.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { ANY, draftOf, OWN, type Draft } from "./edit.ts";
import { FieldLines } from "./FieldLines.tsx";
import {
  actions,
  lineErrors,
  protocols,
  type Action,
  type LineError,
  type RuleRow,
} from "./rules.ts";
import { actionWord, effectOf } from "./words.ts";

/** `stored` is offered too where it is none of the listed: the server takes more names for some. */
const protocolOptions = (stored: string) => [
  { value: ANY, label: t("payload.add.anyProtocol") },
  ...(stored === OWN ? [{ value: OWN, label: t("payload.edit.ownProtocols") }] : []),
  ...[...new Set<string>([...protocols, stored])]
    .filter((p) => p !== ANY && p !== OWN)
    .map((p) => ({ value: p, label: label(p) })),
];
const actionOptions = () => actions.map((a) => ({ value: a, label: actionWord(a) }));

const NO_ERRORS: ReadonlyMap<number, LineError> = new Map();

/** The form of a rule. Mounted only while open, so every opening starts from what is stored. */
export function AddRuleDialog({
  edited,
  busy,
  save,
  onClose,
}: {
  /** The rule to change; absent for a new one. */
  edited?: RuleRow;
  busy: boolean;
  /** True when the rule was stored. */
  save: (draft: Draft) => Promise<boolean>;
  onClose: () => void;
}) {
  const [start] = useState(() => draftOf(edited));
  const [draft, setDraft] = useState(start);
  const [errors, setErrors] = useState(NO_ERRORS);
  const set = (change: Partial<Draft>) => setDraft((held) => ({ ...held, ...change }));

  const submit = async () => {
    const wrong = lineErrors(draft.lines);
    setErrors(wrong);
    if (wrong.size) return;
    if (await save(draft)) onClose();
  };

  return (
    <FormDialog
      title={edited ? t("payload.edit.title") : t("payload.page.add")}
      submitLabel={edited ? t("payload.edit.submit") : t("payload.add.submit")}
      busy={busy}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <FormLayout>
        <ModelsField
          label={t("payload.col.model")}
          description={t("payload.add.modelHint")}
          placeholder={t("payload.add.allModels")}
          served={useServedModelNames()}
          models={draft.names}
          onChange={(names) => set({ names })}
        />
        <Selector
          label={t("payload.add.protocol")}
          value={draft.protocol}
          options={protocolOptions(start.protocol)}
          onChange={(protocol) => set({ protocol })}
        />
        <Selector
          label={t("payload.col.action")}
          description={effectOf(draft.action)}
          value={draft.action}
          options={actionOptions()}
          onChange={(value) => set({ action: value as Action })}
        />
        <FieldLines
          lines={draft.lines}
          hasValue={draft.action !== "filter"}
          errors={errors}
          onChange={(lines) => {
            set({ lines });
            setErrors(NO_ERRORS);
          }}
        />
      </FormLayout>
    </FormDialog>
  );
}
