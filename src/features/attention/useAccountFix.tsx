// The two writes of this page: switching an account on or off, and trying it again.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "../../components/ConfirmDialog.tsx";
import { useQuota } from "../../app/QuotaProvider.tsx";
import { rereadPrices, serverKeys } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import {
  switchCredentials,
  type Credential,
  type CredentialList,
} from "../../lib/api/credentials.ts";
import { resetCooldown } from "../../lib/api/routing.ts";
import { credName } from "../../lib/credentials.ts";
import { list, t } from "../../lib/i18n.ts";
import { sameFile } from "../../lib/attention.ts";

/** A switch that reaches more accounts than the one it was pressed for. */
type Asked = { account: Credential; disabled: boolean; others: Credential[] };

/** `onDone` runs once a write went through and the list shows it. */
export function useAccountFix(onDone: () => void) {
  const action = useAction("attention");
  const queryClient = useQueryClient();
  const quota = useQuota();
  const [pressed, setPressed] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);

  const run = async (control: string, work: () => Promise<unknown>, success: string) => {
    const ok = await action.run(async () => {
      setPressed(control);
      try {
        await work();
      } finally {
        void rereadPrices(queryClient);
        await queryClient.invalidateQueries({ queryKey: serverKeys.credentials });
      }
    }, success);
    if (ok) onDone();
  };
  const send = (account: Credential, disabled: boolean) =>
    void run(
      "switch",
      () => switchCredentials([account], disabled),
      disabled ? t("attention.done.disabled") : t("attention.done.enabled"),
    );

  return {
    /** Whether the write of the button `control` is under way. */
    isBusy: (control: string) => action.busy && pressed === control,
    retry: (account: Credential) =>
      void run(
        "retry",
        async () => {
          await resetCooldown(account.id);
          quota.verified(account);
        },
        t("attention.done.reset"),
      ),
    /** The server switches whole files, so it asks first when that reaches other accounts. */
    setDisabled: (account: Credential, disabled: boolean) => {
      const all = queryClient.getQueryData<CredentialList>(serverKeys.credentials)?.credentials;
      const others = sameFile(account, all ?? []);
      if (others.length) setAsked({ account, disabled, others });
      else send(account, disabled);
    },
    dialog: (
      <ConfirmDialog
        isOpen={!!asked}
        onOpenChange={(open) => !open && setAsked(null)}
        title={
          asked?.disabled
            ? t("attention.confirm.disable", { name: credName(asked.account) })
            : t("attention.confirm.enable", { name: asked ? credName(asked.account) : "" })
        }
        description={t("attention.confirm.sameFile", {
          names: list((asked?.others ?? []).map(credName)),
        })}
        actionLabel={asked?.disabled ? t("attention.fix.disable") : t("attention.fix.enable")}
        cancelLabel={t("app.dialog.cancel")}
        onAction={() => {
          if (asked) send(asked.account, asked.disabled);
          setAsked(null);
        }}
      />
    ),
  };
}

export type AccountFix = ReturnType<typeof useAccountFix>;
