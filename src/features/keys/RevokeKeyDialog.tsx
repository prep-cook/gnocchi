import { useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Text } from "@astryxdesign/core/Text";
import { useClientKeys, useClientKeyWrite } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { deleteClientKey, saveClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { keyName } from "../../lib/clientKeys.ts";
import { equal } from "../../lib/compare.ts";
import { t } from "../../lib/i18n.ts";
import { switched } from "./limits.ts";

type Props = {
  /** The key as the page has it now. */
  resource: ClientKey;
  onClose: () => void;
};

/** The two writes the question can lead to, one at a time. */
function useRevoke(resource: ClientKey, onClose: () => void) {
  const action = useAction("keys");
  const write = useClientKeyWrite(action);
  const [pressed, setPressed] = useState<"off" | "revoke">();
  const turnOff = async () => {
    if (action.busy) return;
    setPressed("off");
    const spec = switched(resource.spec, false);
    const store = () => saveClientKey(resource, spec, resource.description ?? "");
    if (await write(store, t("keys.toggle.off"))) onClose();
  };
  /** `isWarned`: the question on screen says that revoking opens the server. */
  const revoke = async (isWarned: boolean) => {
    if (action.busy) return;
    setPressed("revoke");
    let isDeleted = false;
    const remove = async () => {
      isDeleted = await deleteClientKey(resource, isWarned);
    };
    // A key that stayed is now the only one: the list read after the write brings the warning.
    if (!(await write(remove)) || !isDeleted) return;
    action.saved(t("keys.revoke.revoked"));
    onClose();
  };
  return {
    busy: action.busy,
    isRevoking: action.busy && pressed === "revoke",
    turnOff: () => void turnOff(),
    revoke: (isWarned: boolean) => void revoke(isWarned),
  };
}

type Asking = Props & { writes: ReturnType<typeof useRevoke> };

/**
 * Without a client key the server serves anyone who reaches it, while a key that is off keeps it
 * shut. So for the only key, turning it off comes first.
 */
function LastKeyDialog({ resource, onClose, writes }: Asking) {
  const { busy, isRevoking, revoke, turnOff } = writes;
  const isOff = !!resource.spec.disabled;
  const revokeAnyway = () => revoke(true);
  return (
    <FormDialog
      title={t("keys.revoke.title", { key: keyName(resource) })}
      submitLabel={isOff ? t("keys.revoke.action") : t("keys.revoke.turnOff")}
      busy={busy}
      isDestructive={isOff}
      second={
        isOff
          ? undefined
          : {
              label: t("keys.revoke.action"),
              isBusy: isRevoking,
              isDestructive: true,
              onPress: revokeAnyway,
            }
      }
      onSubmit={isOff ? revokeAnyway : turnOff}
      onClose={onClose}
    >
      <Text>{isOff ? t("keys.revoke.lastOff") : t("keys.revoke.last")}</Text>
    </FormDialog>
  );
}

function OtherKeyDialog({ resource, onClose, writes }: Asking) {
  const { busy, revoke } = writes;
  return (
    <AlertDialog
      isOpen
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t("keys.revoke.title", { key: keyName(resource) })}
      description={t("keys.revoke.description")}
      actionLabel={t("keys.revoke.action")}
      cancelLabel={t("app.dialog.cancel")}
      isActionLoading={busy}
      onAction={() => revoke(false)}
    />
  );
}

export function RevokeKeyDialog({ resource, onClose }: Props) {
  const keys = useClientKeys().data?.resources;
  const isLast = keys?.length === 1 && keys[0].id === resource.id;
  const latest = { resource, isLast };
  // Held while a write is on its way: what is read after it changes under the dialog. The writes
  // are for the revision on screen, so a key that changed is refused until its question shows that.
  const [shown, setShown] = useState(latest);
  const writes = useRevoke(shown.resource, onClose);
  if (!writes.busy && !equal(shown, latest)) setShown(latest);
  const asked = { ...shown, onClose, writes };
  return shown.isLast ? <LastKeyDialog {...asked} /> : <OtherKeyDialog {...asked} />;
}
