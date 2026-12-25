import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { useClientKeyWrite } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { deleteClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { t } from "../../lib/i18n.ts";

/** `name` is taken when the row asks, so it stays right while the list is reread. */
export function RevokeKeyDialog({
  resource,
  name,
  onClose,
}: {
  resource: ClientKey;
  name: string;
  onClose: () => void;
}) {
  const action = useAction("keys");
  const write = useClientKeyWrite(action);
  const revoke = async () => {
    if (await write(() => deleteClientKey(resource), t("keys.revoke.revoked"))) onClose();
  };
  return (
    <AlertDialog
      isOpen
      onOpenChange={(open) => !open && !action.busy && onClose()}
      title={t("keys.revoke.title", { key: name })}
      description={t("keys.revoke.description")}
      actionLabel={t("keys.revoke.action")}
      cancelLabel={t("app.dialog.cancel")}
      isActionLoading={action.busy}
      onAction={() => void revoke()}
    />
  );
}
