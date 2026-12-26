import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { useSession } from "../../app/Session.tsx";
import { useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { KeyField } from "../../components/KeyField.tsx";
import type { Passkey } from "../../lib/api/passkeys.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { removePasskey } from "../../lib/passkeyWrites.ts";
import { roles } from "../../themes/site/roles.ts";
import { passkeyKeys } from "./queries.ts";
import { useKeyAgain } from "./useKeyAgain.ts";

type Props = {
  passkey: Passkey;
  /** Settings holds changes that signing out drops. */
  hasUnsaved: boolean;
};

/** The question, with the key the server wants for the answer: AlertDialog holds no field. */
function DeletePasskeyDialog({ passkey, hasUnsaved, onClose }: Props & { onClose: () => void }) {
  const { sessionsEnded } = useSession();
  const action = useAction("passkeys");
  const queryClient = useQueryClient();
  const key = useKeyAgain();

  const remove = async (secret: string) => {
    let isConfirmed: boolean;
    try {
      isConfirmed = await removePasskey(passkey, secret);
    } catch (e) {
      // Another browser may have deleted it.
      void queryClient.invalidateQueries({ queryKey: passkeyKeys.list });
      throw e;
    }
    sessionsEnded();
    if (isConfirmed) notify("success", t("passkeys.delete.done"));
    else notify("error", t("passkeys.delete.unconfirmed"));
  };
  const submit = () => {
    if (key.isTyped()) void action.run(() => key.withKey(remove));
  };

  return (
    <FormDialog
      title={t("passkeys.delete.title", { name: passkey.label })}
      submitLabel={t("passkeys.delete.button")}
      busy={action.busy}
      isDestructive
      onSubmit={submit}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <Text>{t("passkeys.delete.description")}</Text>
        {hasUnsaved && <Text>{t("passkeys.delete.unsaved")}</Text>}
        <KeyField {...key.field} label={t("app.signIn.managementKey")} kind="new" submit={submit} />
      </VStack>
    </FormDialog>
  );
}

export function DeletePasskey(props: Props) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button
        label={t("passkeys.delete.of", { name: props.passkey.label })}
        variant="secondary"
        onClick={() => setOpen(true)}
      >
        {t("passkeys.delete.button")}
      </Button>
      {isOpen && <DeletePasskeyDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
