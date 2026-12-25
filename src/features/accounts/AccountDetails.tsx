// The open account: its state, why, what is left of each quota and the switch, then its settings.
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { AccountState } from "../../components/AccountState.tsx";
import { nextOf } from "../../components/accountWords.ts";
import { Details } from "../../components/Details.tsx";
import { useAvailable } from "../../app/useAvailable.ts";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { quotaWhy, QuotaWindow } from "../../components/QuotaWindow.tsx";
import { UpstreamReply } from "../../components/UpstreamReply.tsx";
import { routes } from "../../lib/api/routes.ts";
import { sum, upstreamMessage } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { quotaErrorText } from "../../lib/quota.ts";
import { canConnect } from "../../lib/signInProviders.ts";
import { roles } from "../../themes/site/roles.ts";
import { AccountFields, type HeldDraft } from "./AccountFields.tsx";
import { AccountMenu, quotaCheck, type AccountProps } from "./AccountMenu.tsx";

/** Every window the provider reported, or why there is none. */
function Quota({ row, quota, now }: AccountProps) {
  const limits = quota.limits(row.account);
  const windows = limits && "windows" in limits ? limits.windows : [];
  const staleFor = row.view.stale && limits && "at" in limits ? now - limits.at : null;
  const why = limits?.error
    ? t("accounts.panel.usageFailed", { error: quotaErrorText(limits.error) })
    : windows.length
      ? ""
      : quotaWhy(row.view.why);
  return (
    <PanelBlock title={t("accounts.columns.left")}>
      {windows.map((window, i) => (
        <QuotaWindow key={i} window={window} staleFor={staleFor} now={now} />
      ))}
      {why && (
        <Text type={roles.textType.supporting} color="secondary">
          {why}
        </Text>
      )}
    </PanelBlock>
  );
}

function Actions(props: AccountProps) {
  const { row, rows, writes, quota } = props;
  const isAvailable = useAvailable();
  const connect = useConnectAccount();
  const only = new Set([row.key]);
  const isOn = !row.account.disabled;
  const { icon, ...check } = quotaCheck(props);
  return (
    <>
      {row.view.state.state === "signIn" && canConnect(row.provider) ? (
        <Button
          label={t("accounts.actions.signIn")}
          variant="primary"
          onClick={() => connect(row.provider)}
        />
      ) : (
        <Button
          {...check}
          icon={<Icon icon={icon} size="sm" />}
          isLoading={quota.pending(row.account) === "checking"}
        />
      )}
      <AccountMenu {...props} place="details" />
      <Switch
        label={t("accounts.actions.enable")}
        value={isOn}
        isLoading={writes.isBusy(isOn ? "disable" : "enable", only)}
        isDisabled={!isAvailable(routes.batchCredentials)}
        onChange={(on) => writes.setStatus(rows, only, !on)}
      />
    </>
  );
}

export function AccountDetails({
  held,
  onClose,
  ...props
}: AccountProps & { held: HeldDraft; onClose: () => void }) {
  const { row, writes, now } = props;
  const message = row.view.ready ? "" : upstreamMessage(row.account);
  return (
    <Details
      title={row.name}
      state={<AccountState row={row} now={now} />}
      note={nextOf(row.view, row.account)}
      actions={<Actions {...props} />}
      facts={[
        [
          t("accounts.panel.recent"),
          row.buckets
            ? t("accounts.panel.requests", {
                total: sum(row.buckets.total),
                failed: sum(row.buckets.failed),
              })
            : t("app.quota.notReported"),
        ],
      ]}
      record={
        <VStack gap={roles.gap.card}>
          {message && <UpstreamReply message={message} />}
          <Quota {...props} />
          <Divider />
          <AccountFields row={row} writes={writes} held={held} />
        </VStack>
      }
      onClose={onClose}
    />
  );
}
