// What can be done to one account: in its row, in the row's menu and in its details.
import type { DropdownMenuItemData, DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import type { IconProps } from "@astryxdesign/core/Icon";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { RowAction, RowActions } from "../../components/RowActions.tsx";
import type { useQuota } from "../../app/QuotaProvider.tsx";
import { icons } from "../../components/icons.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import type { Row } from "../../lib/accountRows.ts";
import type { AccountUsage } from "../../lib/accountUsage.ts";
import { downloadCredential, refreshCredential } from "../../lib/api/credentials.ts";
import { routes } from "../../lib/api/routes.ts";
import { resetCooldown } from "../../lib/api/routing.ts";
import { usageOf } from "../../lib/credentials.ts";
import { saveBlob } from "../../lib/download.ts";
import { t } from "../../lib/i18n.ts";
import { span } from "../../lib/time.ts";
import { stepOf } from "../../lib/triage.ts";
import { unfinishedReset } from "../../lib/usageResets.ts";
import { roles } from "../../themes/site/roles.ts";
import { reach } from "./rows.ts";
import type { Writes } from "./writes.tsx";

export type AccountProps = {
  row: Row;
  /**
   * The page as it is at the press. `rows`: every account, whatever the page lists, as a file can
   * hold several. `shown`: the ids of the rows drawn, not those filtered out, past a card's cut or
   * in a folded card. `onDeleted`: unticks the deleted rows and closes the details of one of them.
   */
  atPress: () => { rows: Row[]; shown: string[]; onDeleted: (keys: string[]) => void };
  quota: ReturnType<typeof useQuota>;
  writes: Writes;
};

/** `wait`: milliseconds until the account's quota may be checked again. */
type ActionsProps = AccountProps & { wait: number };

/** The quota check's words and whether it can start: one at a time, every 2 minutes an account. */
function quotaCheck({ row, quota, wait }: ActionsProps) {
  const a = row.account;
  const pending = quota.pending(a);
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
  /** What the action does, where its label does not say enough. */
  tooltip?: string;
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
export function rowButtonOf(row: Row) {
  const { state } = row.view.state;
  if (state === "signIn" || state === "verify") return state;
  return stepOf(row.view) === "wait" ? "cooldown" : null;
}

/** The reset of the local cooldown, which asks first. */
export function askCooldownReset(props: AccountProps) {
  const { row, writes, quota } = props;
  writes.ask({
    title: t("accounts.confirm.cooldownTitle", { name: row.name }),
    description: t("accounts.confirm.cooldownDetail"),
    actionLabel: t("accounts.actions.resetCooldown"),
    run: send(
      props,
      "cooldown",
      async () => {
        await resetCooldown(row.account.id);
        quota.verified(row.account);
      },
      t("accounts.done.cooldownReset"),
    ),
  });
}

/** Why no usage reset can be used; "" when one can. Before a check nobody knows whether there is one. */
function resetHindrance(usage: AccountUsage | undefined) {
  if (!usage) return t("accounts.actions.resetUsageUnchecked");
  const { resets, list = [] } = usage;
  if (resets === undefined) return t("accounts.actions.resetUsageUnreported");
  if (!resets) return t("accounts.actions.resetUsageNone");
  if (!list.length || list.some(({ waits }) => !waits)) return "";
  return list.some(({ waits }) => waits === "limit")
    ? t("accounts.actions.resetUsageAtLimit")
    : t("accounts.actions.resetUsageLater");
}

/** One whose outcome is not known can be tried again, whatever a check has read since. */
function usageResetOf({ row, quota, writes }: ActionsProps): Action | false {
  if (row.provider !== "codex" && row.provider !== "claude") return false;
  const usage = usageOf(quota.limits(row.account));
  const hindrance = unfinishedReset(row.account) ? "" : resetHindrance(usage);
  return {
    label: hindrance || t("accounts.actions.resetUsage"),
    icon: icons.resetUsage,
    isBusy: writes.isBusy("resetUsage", new Set([row.key])),
    isDisabled: writes.busy || !!hindrance,
    onClick: () => writes.askUsage({ kind: "reset", row }),
  };
}

/** What an account's row, menu and details offer; each decides which of them apply there. */
export function useAccountActions(props: ActionsProps) {
  const { row, atPress, writes } = props;
  const isAvailable = useAvailable();
  const a = row.account;
  const only = new Set([row.key]);
  const busy = (id: string) => writes.isBusy(id, only);
  const quota: Action = {
    ...quotaCheck(props),
    isBusy: props.quota.pending(a) === "checking",
  };
  const usageReset = usageResetOf(props);
  const models: Action = {
    label: t("accounts.actions.models"),
    icon: icons.models,
    isBusy: false,
    isDisabled: !isAvailable(routes.listCredentialModels),
    onClick: () => writes.open({ kind: "models", row }),
  };
  const test: Action = {
    label: t("accounts.actions.test"),
    icon: icons.test,
    isBusy: false,
    isDisabled: a.disabled || !isAvailable(routes.testCredential),
    onClick: () => writes.open({ kind: "test", row }),
  };
  const refresh: Action = {
    label: t("accounts.actions.refresh"),
    tooltip: t("accounts.actions.refreshHint"),
    icon: icons.refresh,
    isBusy: busy("refresh"),
    isDisabled: writes.busy || !isAvailable(routes.refreshCredential),
    onClick: send(props, "refresh", () => refreshCredential(a.id), t("accounts.done.refreshed")),
  };
  const cooldown: Action = {
    label: t("accounts.actions.resetCooldown"),
    icon: icons.resetCooldown,
    isBusy: busy("cooldown"),
    isDisabled: writes.busy || !isAvailable(routes.resetCooldown),
    onClick: () => askCooldownReset(props),
  };
  const download: Action = {
    label: t("accounts.actions.download"),
    icon: icons.download,
    isBusy: busy("download"),
    isDisabled: writes.busy || a.runtime_only,
    onClick: () =>
      void writes.run("download", only, async () =>
        saveBlob(await downloadCredential(a.id), a.name),
      ),
  };
  const remove: Action = {
    label: t("accounts.actions.delete"),
    icon: icons.delete,
    isBusy: busy("delete"),
    isDisabled: writes.busy || a.runtime_only || !isAvailable(routes.batchCredentials),
    onClick: () => {
      const { rows, shown, onDeleted } = atPress();
      writes.remove(reach(rows, only), only, shown, onDeleted);
    },
  };
  return { quota, usageReset, models, test, refresh, cooldown, download, remove };
}

/**
 * Whether a cooldown can be ended that the button beside the state does not end: cooling models leave
 * the account ready, and one that was verified is taken up again by the reset.
 */
const hasOwnReset = ({ view }: Row) => !!view.state.modelsCooling || view.state.state === "verify";

/** The actions of a row beside its switch and the button its state asks for. */
export function AccountRowActions(props: ActionsProps) {
  const { quota, refresh, cooldown, download, remove } = useAccountActions(props);
  const place = ({ isBusy, ...action }: Action) => (
    <RowAction {...action} name={props.row.name} isLoading={isBusy} />
  );
  return (
    <RowActions
      places={[
        // Few rows have it, so its place stands first, where an empty one leaves no hole.
        hasOwnReset(props.row) && place(cooldown),
        props.quota.hasSource(props.row.account) && place(quota),
        place(refresh),
        place(download),
        place(remove),
      ]}
    />
  );
}

/**
 * What a phone's row holds beside its switch and, under the name, the link to sign in again or to
 * verify the account.
 */
export function AccountMenu({ showDetails, ...props }: ActionsProps & { showDetails: () => void }) {
  const { quota, usageReset, models, test, refresh, cooldown, download, remove } =
    useAccountActions(props);
  const hasReset = rowButtonOf(props.row) === "cooldown" || hasOwnReset(props.row);
  const actions = [
    models,
    test,
    ...(usageReset ? [usageReset] : []),
    refresh,
    ...(hasReset ? [cooldown] : []),
    download,
  ];
  const running = [...actions, remove].find((m) => m.isBusy);
  const item = ({ label, icon, isDisabled, onClick }: Action): DropdownMenuItemData => ({
    label,
    icon,
    isDisabled,
    onClick,
  });
  const items: DropdownMenuOption[] = [
    { label: t("accounts.actions.details"), icon: icons.info, onClick: showDetails },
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
