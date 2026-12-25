// What can be done to one account, in its row's menu and in its details.
import type { DropdownMenuItemData, DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Spinner } from "@astryxdesign/core/Spinner";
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
  /** The accounts listed: the provider's, less those the search and the filter leave out. */
  shown: Row[];
  quota: ReturnType<typeof useQuota>;
  writes: Writes;
  now: number;
  onDeleted: (keys: string[]) => void;
};

/** The quota check's words and whether it can start: one at a time, every 2 minutes an account. */
export function quotaCheck({ row, quota, now }: Pick<AccountProps, "row" | "quota" | "now">) {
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

/** A menu row and the name of the write it starts, by which the menu shows it as busy. */
type MenuAction = DropdownMenuItemData & { label: string; busy?: string };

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

/** Token, cooldown and file. */
function fileActions(
  props: AccountProps,
  isAvailable: ReturnType<typeof useAvailable>,
): MenuAction[] {
  const { row, writes } = props;
  const a = row.account;
  return [
    {
      label: t("accounts.actions.refresh"),
      icon: icons.refresh,
      busy: "refresh",
      isDisabled: !isAvailable(routes.refreshCredential),
      onClick: send(props, "refresh", () => refreshCredential(a.id), t("accounts.done.refreshed")),
    },
    {
      label: t("accounts.actions.resetCooldown"),
      icon: icons.resetCooldown,
      busy: "cooldown",
      isDisabled: !isAvailable(routes.resetCooldown),
      onClick: () =>
        writes.ask({
          title: t("accounts.confirm.cooldownTitle", { name: row.name }),
          description: t("accounts.confirm.cooldownDetail"),
          actionLabel: t("accounts.actions.resetCooldown"),
          run: send(props, "cooldown", () => resetCooldown(a.id), t("accounts.done.cooldownReset")),
        }),
    },
    {
      label: t("accounts.actions.download"),
      icon: icons.download,
      busy: "download",
      isDisabled: a.runtime_only,
      onClick: () =>
        void writes.run("download", new Set([row.key]), async () =>
          saveBlob(await downloadCredential(a.id), a.name),
        ),
    },
  ];
}

/** The switch and the quota check are controls of their own in the details, so not in its menu. */
function switchActions(
  props: AccountProps,
  isAvailable: ReturnType<typeof useAvailable>,
): MenuAction[] {
  const { row, rows, writes } = props;
  const isOff = row.account.disabled;
  return [
    {
      label: isOff ? t("accounts.actions.enable") : t("accounts.actions.disable"),
      icon: icons.enable,
      busy: isOff ? "enable" : "disable",
      isDisabled: !isAvailable(routes.batchCredentials),
      onClick: () => writes.setStatus(rows, new Set([row.key]), !isOff),
    },
    quotaCheck(props),
  ];
}

export function AccountMenu({ isInDetails, ...props }: AccountProps & { isInDetails?: boolean }) {
  const isAvailable = useAvailable();
  const connect = useConnectAccount();
  const { row, rows, shown, writes, onDeleted } = props;
  const only = new Set([row.key]);
  const signIn: MenuAction = {
    label: t("accounts.actions.signIn"),
    icon: icons.signIn,
    onClick: () => connect(row.provider),
  };
  const remove: MenuAction = {
    label: t("accounts.actions.delete"),
    icon: icons.delete,
    busy: "delete",
    isDisabled: row.account.runtime_only || !isAvailable(routes.batchCredentials),
    onClick: () => writes.remove(reach(rows, only), only, shown, onDeleted),
  };
  const actions = [
    ...(isInDetails ? [] : switchActions(props, isAvailable)),
    ...fileActions(props, isAvailable),
    ...(stepOf(row.view) === "act" && canConnect(row.provider) ? [signIn] : []),
  ];
  const running = [...actions, remove].find((m) => m.busy && writes.isBusy(m.busy, only));
  const item = ({ label, icon, isDisabled, onClick }: MenuAction): DropdownMenuItemData => ({
    label,
    icon,
    isDisabled,
    onClick,
  });
  const items: DropdownMenuOption[] = [...actions.map(item), { type: "divider" }, item(remove)];
  return (
    <MoreMenu
      label={t("accounts.actions.of", { name: row.name })}
      size={isInDetails ? "md" : roles.rowAction.size}
      variant={isInDetails ? "secondary" : roles.rowAction.variant}
      alignment="end"
      icon={running ? <Spinner size="sm" aria-label={running.label} /> : undefined}
      items={items}
    />
  );
}
