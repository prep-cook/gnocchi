import { useState } from "react";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useClientKeyWrite } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { renameClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { t } from "../../lib/i18n.ts";

/**
 * The name of one key; saving it empty removes it. `name` is what the row called the key when it
 * asked, `resource` the revision the save is conditional on, and `held` the keys the table shows in
 * full, the only ones the page can compare a name with.
 */
export function RenameKeyDialog({
  resource,
  name,
  held,
  onClose,
}: {
  resource: ClientKey;
  name: string;
  held: string[];
  onClose: () => void;
}) {
  const action = useAction("keys");
  const write = useClientKeyWrite(action);
  const [draft, setDraft] = useState(resource.description ?? "");
  const [error, setError] = useState("");
  const save = async () => {
    const next = draft.trim();
    if (next === (resource.description ?? "")) return onClose();
    if (held.includes(next)) return setError(t("keys.name.holdsKey"));
    if (await write(() => renameClientKey(resource, next), t("keys.rename.saved"))) onClose();
  };
  return (
    <FormDialog
      title={t("keys.rename.title", { key: name })}
      submitLabel={t("keys.rename.submit")}
      busy={action.busy}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <TextInput
        label={t("keys.add.name")}
        width="100%"
        value={draft}
        status={error ? { type: "error", message: error } : undefined}
        onChange={(value) => {
          setDraft(value);
          setError("");
        }}
        onEnter={() => void save()}
      />
    </FormDialog>
  );
}
