import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useAbort } from "../../app/useAbort.ts";
import { failureNotice, useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { KeyField } from "../../components/KeyField.tsx";
import { StateText } from "../../components/Titled.tsx";
import { deviceName } from "../../lib/deviceName.ts";
import { t } from "../../lib/i18n.ts";
import {
  addPasskey,
  holdsKey,
  isPasskeyName,
  MAX_NAME,
  WrongKeyError,
} from "../../lib/passkeyWrites.ts";
import { roles } from "../../themes/site/roles.ts";
import { passkeyKeys, showAdded } from "./queries.ts";
import { useKeyAgain } from "./useKeyAgain.ts";

/** A name and the management key, then the browser's prompt; a cancelled prompt changes nothing. */
function AddPasskeyDialog({ onClose }: { onClose: () => void }) {
  const action = useAction("passkeys");
  const queryClient = useQueryClient();
  const { start } = useAbort();
  const key = useKeyAgain();
  const [name, setName] = useState(() => deviceName(navigator.userAgent));
  const [nameError, setNameError] = useState("");
  const [failure, setFailure] = useState("");

  const label = name.trim();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: passkeyKeys.list });
  const add = async (secret: string) => {
    setFailure("");
    try {
      const added = await addPasskey(label, secret, start(), refresh);
      if (!added) return;
      showAdded(queryClient, added);
    } catch (e) {
      if (e instanceof WrongKeyError) throw e;
      // Not a toast: one would still say on the sign-in page that this device has a passkey.
      return setFailure(failureNotice(e)?.message ?? "");
    }
    refresh();
    action.saved(t("passkeys.add.done", { name: label }));
    onClose();
  };
  const submit = () => {
    if (!isPasskeyName(label)) return setNameError(t("passkeys.add.nameLength", { max: MAX_NAME }));
    if (!key.isTyped()) return;
    // The list shows a name in full.
    if (holdsKey(label, key.secret)) return setNameError(t("passkeys.add.nameHoldsKey"));
    void action.run(() => key.withKey(add));
  };

  return (
    <FormDialog
      title={t("passkeys.add.button")}
      submitLabel={t("passkeys.add.submit")}
      busy={action.busy}
      onSubmit={submit}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <TextInput
          label={t("passkeys.add.name")}
          width="100%"
          value={name}
          status={nameError ? { type: "error", message: nameError } : undefined}
          onChange={(value) => {
            setName(value);
            setNameError("");
          }}
          onEnter={submit}
        />
        <KeyField
          {...key.field}
          label={t("app.signIn.managementKey")}
          kind="new"
          hasAutoFocus={false}
          submit={submit}
        />
        {failure && (
          <VStack role="alert">
            <StateText state="attention">{failure}</StateText>
          </VStack>
        )}
      </VStack>
    </FormDialog>
  );
}

export function AddPasskey({ isFull }: { isFull: boolean }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button
        label={t("passkeys.add.button")}
        variant="secondary"
        isDisabled={isFull}
        onClick={() => setOpen(true)}
      />
      {isOpen && <AddPasskeyDialog onClose={() => setOpen(false)} />}
    </>
  );
}
