import { useState } from "react";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { FormDialog } from "../../components/FormDialog.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { FieldLines } from "./FieldLines.tsx";
import {
  actions,
  lineErrors,
  paramsOf,
  protocols,
  type Action,
  type FieldLine,
  type LineError,
  type Rule,
} from "./rules.ts";
import { actionWord, effectOf } from "./words.ts";

// Selector holds no empty value, so "All" has a name of its own.
const ANY = "any";

const protocolOptions = () => [
  { value: ANY, label: t("payload.add.anyProtocol") },
  ...protocols.map((p) => ({ value: p, label: label(p) })),
];
const actionOptions = () => actions.map((a) => ({ value: a, label: actionWord(a) }));

const NO_ERRORS: ReadonlyMap<number, LineError> = new Map();

/** The add-rule form. Mounted only while open, so every opening starts from the defaults. */
export function AddRuleDialog({
  busy,
  add,
  onClose,
}: {
  busy: boolean;
  /** Writes the rule into its action's list; true when it was stored. */
  add: (action: Action, rule: Rule) => Promise<boolean>;
  onClose: () => void;
}) {
  const [model, setModel] = useState("*");
  const [protocol, setProtocol] = useState(ANY);
  const [action, setAction] = useState<Action>("default");
  const [lines, setLines] = useState<FieldLine[]>([{ id: 0, path: "", value: "" }]);
  const [modelError, setModelError] = useState("");
  const [errors, setErrors] = useState(NO_ERRORS);

  const submit = async () => {
    const name = model.trim();
    const wrong = lineErrors(lines);
    setModelError(name ? "" : t("payload.add.modelRequired"));
    setErrors(wrong);
    if (!name || wrong.size) return;
    const models = [protocol === ANY ? { name } : { name, protocol }];
    if (await add(action, { models, params: paramsOf(action, lines) })) onClose();
  };

  return (
    <FormDialog
      title={t("payload.page.add")}
      submitLabel={t("payload.add.submit")}
      busy={busy}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <FormLayout>
        <TextInput
          label={t("payload.col.model")}
          description={t("payload.add.modelHint")}
          value={model}
          status={modelError ? { type: "error", message: modelError } : undefined}
          onChange={(value) => {
            setModel(value);
            setModelError("");
          }}
        />
        <Selector
          label={t("payload.add.protocol")}
          value={protocol}
          options={protocolOptions()}
          onChange={setProtocol}
        />
        <Selector
          label={t("payload.col.action")}
          description={effectOf(action)}
          value={action}
          options={actionOptions()}
          onChange={(value) => setAction(value as Action)}
        />
        <FieldLines
          lines={lines}
          hasValue={action !== "filter"}
          errors={errors}
          onChange={(next) => {
            setLines(next);
            setErrors(NO_ERRORS);
          }}
        />
      </FormLayout>
    </FormDialog>
  );
}
