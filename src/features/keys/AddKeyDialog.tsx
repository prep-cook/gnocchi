import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useClientKeyWrite } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { icons } from "../../components/icons.ts";
import { createClientKey } from "../../lib/api/clientKeys.ts";
import { holdsKey, keyProblem, newKey } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { roles } from "../../themes/site/roles.ts";
import { LimitFields } from "./LimitFields.tsx";
import { draftOf, specOf } from "./limits.ts";
import { dateProblem, saveForm, statusAt, type Problem } from "./refusal.ts";

/** The key itself, which can be typed over or made again. */
function NewKeyField({
  value,
  problem,
  onChange,
  onSubmit,
}: {
  value: string;
  problem: Problem | null;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <VStack gap={3} hAlign="start">
      <TextInput
        label={t("keys.add.field")}
        width="100%"
        value={value}
        status={statusAt(problem, "key")}
        onChange={onChange}
        onEnter={onSubmit}
      />
      <Button
        label={t("keys.add.regenerate")}
        icon={<Icon icon={icons.refresh} size="sm" />}
        onClick={() => onChange(newKey())}
      />
    </VStack>
  );
}

/** What the form itself can tell is wrong before it asks the server anything. */
function ownProblem(key: string, name: string): Problem | null {
  const problem = keyProblem(key);
  if (problem === "required") return { field: "key", message: t("keys.add.required") };
  if (problem === "spaces") return { field: "key", message: t("app.clientKey.spaces") };
  return holdsKey(name, [key]) ? { field: "name", message: t("keys.name.holdsKey") } : null;
}

/** Says that the key was made, and offers to set a tool up with it. */
function announce(id: string, isCopied: boolean, saved: ReturnType<typeof useAction>["saved"]) {
  const setUp = {
    label: t("app.nav.use"),
    run: () => {
      location.hash = `#clients?${new URLSearchParams({ open: "use", key: id })}`;
    },
  };
  if (isCopied) saved(t("keys.add.copied"), setUp);
  else notify("error", t("keys.add.copyFailed"), setUp);
}

/**
 * The add-key form, opening with a new random key shown in full; adding also copies it, the one
 * time it is on screen unasked. Mounted only while open, so every opening makes a new key.
 */
export function AddKeyDialog({ onClose }: { onClose: () => void }) {
  const action = useAction("keys");
  const write = useClientKeyWrite(action);
  const { copy } = useClipboard();
  const [name, setName] = useState("");
  const [draft, setDraft] = useState(newKey);
  const [limits, setLimits] = useState(() => draftOf());
  const [problem, setProblem] = useState<Problem | null>(null);

  /** A change of any field takes the last complaint away. */
  const edited =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setProblem(null);
    };

  const submit = async () => {
    const key = draft.trim();
    const found = ownProblem(key, name) ?? dateProblem(limits);
    if (found) return setProblem(found);
    let copied = false;
    let made = { id: "", restartRequired: false };
    const add = async () => {
      made = await createClientKey(specOf({ key }, limits), name.trim());
      copied = await copy(key);
    };
    if (!(await saveForm(write, add, ["key", "tokens", "reset", "expiry"], setProblem))) return;
    announce(made.id, copied, action.saved);
    if (made.restartRequired) notify("warning", t("app.restart.pending"));
    onClose();
  };

  return (
    <FormDialog
      title={t("keys.page.add")}
      submitLabel={t("keys.add.submit")}
      busy={action.busy}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <TextInput
          label={t("keys.add.name")}
          isOptional
          width="100%"
          value={name}
          status={statusAt(problem, "name")}
          onChange={edited(setName)}
          onEnter={() => void submit()}
        />
        <NewKeyField
          value={draft}
          problem={problem}
          onChange={edited(setDraft)}
          onSubmit={() => void submit()}
        />
        <LimitFields draft={limits} problem={problem} onChange={edited(setLimits)} />
      </VStack>
    </FormDialog>
  );
}
