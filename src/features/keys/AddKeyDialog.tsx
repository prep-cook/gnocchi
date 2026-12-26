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
import { keyProblem, newKey } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";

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
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");

  const edit = (value: string) => {
    setDraft(value);
    setError("");
    setNameError("");
  };

  const submit = async () => {
    const key = draft.trim();
    const problem = keyProblem(key);
    if (problem === "required") return setError(t("keys.add.required"));
    if (problem === "spaces") return setError(t("app.clientKey.spaces"));
    // A name is shown in full, in lists and logs.
    if (name.includes(key)) return setNameError(t("keys.name.holdsKey"));
    let copied = false;
    let id = "";
    const added = await write(async () => {
      id = await createClientKey(key, name.trim());
      copied = await copy(key);
    });
    if (!added) return;
    const setUp = {
      label: t("app.nav.use"),
      run: () => {
        location.hash = `#clients?${new URLSearchParams({ open: "use", key: id })}`;
      },
    };
    if (copied) action.saved(t("keys.add.copied"), setUp);
    else notify("error", t("keys.add.copyFailed"), setUp);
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
      <VStack gap={4}>
        <TextInput
          label={t("keys.add.name")}
          isOptional
          width="100%"
          value={name}
          status={nameError ? { type: "error", message: nameError } : undefined}
          onChange={(value) => {
            setName(value);
            setNameError("");
          }}
          onEnter={() => void submit()}
        />
        <VStack gap={3} hAlign="start">
          <TextInput
            label={t("keys.add.field")}
            width="100%"
            value={draft}
            status={error ? { type: "error", message: error } : undefined}
            onChange={edit}
            onEnter={() => void submit()}
          />
          <Button
            label={t("keys.add.regenerate")}
            icon={<Icon icon={icons.refresh} size="sm" />}
            onClick={() => edit(newKey())}
          />
        </VStack>
      </VStack>
    </FormDialog>
  );
}
