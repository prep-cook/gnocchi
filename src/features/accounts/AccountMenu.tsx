// What can be done to one account: in its row, in the row's menu and in its details.
import type { DropdownMenuItemData, DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import type { IconProps } from "@astryxdesign/core/Icon";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { RowAction, RowActions } from "../../components/RowActions.tsx";
import { useConnectAccount } from "../../app/connectEntry.ts";
import type { useQuota } from "../../app/QuotaProvider.tsx";
import { icons } from "../../components/icons.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import type { Row } from "../../lib/accountRows.ts";
import { downloadCredential, refreshCredential } from "../../lib/api/credentials.ts";
import { routes } from "../../lib/api/routes.ts";
import { resetCooldown } from "../../lib/api/routing.ts";
import { saveBlob } from "../../lib/download.ts";
import { t } from "../../lib/i18n.ts";
import { canConnect } from "../../lib/signInProviders.ts";
import { span } from "../../lib/time.ts";
import { stepOf } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";
import { reach } from "./rows.ts";
import type { Writes } from "./writes.tsx";

export type AccountProps = {
  row: Row;
  /** Every account, whatever the page lists: a file can hold several. */
  rows: Row[];
  /** The accounts drawn now: not those filtered out, past a card's cut or in a folded card. */
  shown: Row[];
  quota: ReturnType<typeof useQuota>;
  writes: Writes;
  now: number;
  onDeleted: (keys: string[]) => void;
};

/** The quota check's words and whether it can start: one at a time, every 2 minutes an account. */
function quotaCheck({ row, quota, now }: Pick<AccountProps, "row" | "quota" | "now">) {
  const a = row.account;
  const pending = quota.pending(a);
  const wait = quota.wait(a, now);
  const label =
    pending === "queued"
      ? t("accounts.actions.queued")
      : pending === "checking"
        ? t("accounts.actions.checking")
        : wait > 0
          ? t("accounts.actions.checkedWait", { time: span(wait) })
          : t("accounts.actions.checkQuota");
  return {
    label,
    icon: icons.quota,
    isDisabled: !quota.canCheck(a) || !!pending || wait > 0,
    onClick: () => void quota.check(a),
  };
}

export type Action = {
  label: string;
  icon: IconProps["icon"];
  isDisabled?: boolean;
  onClick: () => void;
  /** Its own write runs, or the quota check it started. */
  isBusy: boolean;
};

/** A write of one account, then a reread of the list. */
const send =
  ({ row, writes }: AccountProps, id: string, work: () => Promise<unknown>, success: string) =>
  () =>
    void writes.run(
      id,
      new Set([row.key]),
      async () => {
        await work();
        await writes.reload();
      },
      success,
    );

/** The one button a row shows: what its state asks of the operator. */
export const rowButtonOf = (row: Row) =>
  row.view.state.state === "signIn" ? "signIn" : stepOf(row.view) === "wait" ? "cooldown" : null;

/** The reset of the local cooldown, which asks first. */
export function askCooldownReset(props: AccountProps) {
  const { row, writes } = props;
  writes.ask({
    title: t("accounts.confirm.cooldownTitle", { name: row.name }),
    description: t("accounts.confirm.cooldownDetail"),
    actionLabel: t("accounts.actions.resetCooldown"),
    run: send(
      props,
      "cooldown",
      () => resetCooldown(row.account.id),
      t("accounts.done.cooldownReset"),
    ),
  });
}

/** What an account's row, menu and details offer; each decides which of them apply there. */
export function useAccountActions(props: AccountProps) {
  const { row, rows, shown, writes, onDeleted } = props;
  const isAvailable = useAvailable();
  const connect = useConnectAccount();
  const a = row.account;
  const only = new Set([row.key]);
  const busy = (id: string) => writes.isBusy(id, only);
  const quota: Action = {
    ...quotaCheck(props),
    isBusy: props.quota.pending(a) === "checking",
  };
  const signIn: Action = {
    label: t("accounts.actions.signIn"),
    icon: icons.signIn,
    isBusy: false,
    onClick: () => connect(canConnect(row.provider) ? row.provider : undefined),
  };
  const refresh: Action = {
    label: t("accounts.actions.refresh"),
    icon: icons.refresh,
    isBusy: busy("refresh"),
    isDisabled: !isAvailable(routes.refreshCredential),
    onClick: send(props, "refresh", () => refreshCredential(a.id), t("accounts.done.refreshed")),
  };
  const cooldown: Action = {
    label: t("accounts.actions.resetCooldown"),
    icon: icons.resetCooldown,
    isBusy: busy("cooldown"),
    isDisabled: !isAvailable(routes.resetCooldown),
    onClick: () => askCooldownReset(props),
  };
  const download: Action = {
    label: t("accounts.actions.download"),
    icon: icons.download,
    isBusy: busy("download"),
    isDisabled: a.runtime_only,
    onClick: () =>
      void writes.run("download", only, async () =>
        saveBlob(await downloadCredential(a.id), a.name),
      ),
  };
  const remove: Action = {
    label: t("accounts.actions.delete"),
    icon: icons.delete,
    isBusy: busy("delete"),
    isDisabled: a.runtime_only || !isAvailable(routes.batchCredentials),
    onClick: () => writes.remove(reach(rows, only), only, shown, onDeleted),
  };
  return { quota, signIn, refresh, cooldown, download, remove };
}

/** A cooldown to reset that the row has no button for: cooling models leave the account ready. */
const hasReset = (row: Row, button: "row" | "name") =>
  (rowButtonOf(row) === "cooldown" && button !== "row") || !!row.view.state.modelsCooling;

/** The actions of a row beside its switch and the button its state asks for. */
export function AccountRowActions(props: AccountProps) {
  const { quota, refresh, cooldown, download, remove } = useAccountActions(props);
  const place = ({ isBusy, ...action }: Action) => (
    <RowAction {...action} name={props.row.name} isLoading={isBusy} />
  );
  return (
    <RowActions
      places={[
        // Few rows have it, so its place stands first, where an empty one leaves no hole.
        hasReset(props.row, "row") && place(cooldown),
        props.quota.hasSource(props.row.account) && place(quota),
        place(refresh),
        place(download),
        place(remove),
      ]}
    />
  );
}

type MenuPlace = {
  /** Where the state's button stands: in the row, or only the sign-in, under the name. */
  button: "row" | "name";
  showDetails: () => void;
};

/** What a row's menu holds beside the switch and the button the row already shows. */
export function AccountMenu({ place, ...props }: AccountProps & { place: MenuPlace }) {
  const { quota, refresh, cooldown, download, remove } = useAccountActions(props);
  const actions = [refresh, ...(hasReset(props.row, place.button) ? [cooldown] : []), download];
  const running = [...actions, remove].find((m) => m.isBusy);
  const item = ({ label, icon, isDisabled, onClick }: Action): DropdownMenuItemData => ({
    label,
    icon,
    isDisabled,
    onClick,
  });
  const items: DropdownMenuOption[] = [
    { label: t("accounts.actions.details"), icon: icons.info, onClick: place.showDetails },
    ...(props.quota.hasSource(props.row.account) ? [item(quota)] : []),
    ...actions.map(item),
    { type: "divider" },
    item(remove),
  ];
  return (
    <ActionMenu
      label={t("accounts.actions.of", { name: props.row.name })}
      size={roles.rowAction.size}
      variant={roles.rowAction.variant}
      icon={running ? <Spinner size="sm" aria-label={running.label} /> : undefined}
      items={items}
    />
  );
}
