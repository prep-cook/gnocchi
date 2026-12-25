// The open account: its state, why, what is left of each quota and the switch, then its settings.
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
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
import {
  coolingModels,
  planName,
  recentMinutes,
  sum,
  upstreamMessage,
} from "../../lib/credentials.ts";
import { icons } from "../../components/icons.ts";
import { t } from "../../lib/i18n.ts";
import { accountFilter, logsHref } from "../../lib/logsHref.ts";
import { quotaErrorText } from "../../lib/quota.ts";
import { canConnect } from "../../lib/signInProviders.ts";
import { ago, roughSpan } from "../../lib/time.ts";
import { roles } from "../../themes/site/roles.ts";
import { AccountFields, type HeldDraft } from "./AccountFields.tsx";
import { AccountMenu, quotaCheck, type AccountProps } from "./AccountMenu.tsx";

/** Every window the provider reported, or why there is none. */
function Quota({ row, quota, now }: AccountProps) {
  const limits = quota.limits(row.account);
  const windows = limits && "windows" in limits ? limits.windows : [];
  const staleFor = row.view.staleAt === null ? null : now - row.view.staleAt;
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

/** The models that cool while the account serves, each with when it is back. */
function Cooling({ row, now }: Pick<AccountProps, "row" | "now">) {
  const models = row.view.ready ? coolingModels(row.account, now) : [];
  if (!models.length) return null;
  return (
    <PanelBlock title={t("accounts.panel.cooling")}>
      {models.map(({ model, until }) => (
        <HStack key={model} gap={2} vAlign="center">
          <StackItem size="fill">
            <Text type="code" wordBreak="break-all">
              {model}
            </Text>
          </StackItem>
          <Text type={roles.textType.supporting} color="secondary">
            {t("accounts.state.backIn", { time: roughSpan(until - now) })}
          </Text>
        </HStack>
      ))}
    </PanelBlock>
  );
}

/** Plan, file and last token refresh, each where it is set. */
function accountFacts({ account }: AccountProps["row"], now: number) {
  const facts: [string, string][] = [
    [t("accounts.columns.plan"), planName(account)],
    // Without a document the name is the server's own.
    [t("accounts.panel.file"), account.source === "file" ? account.name : ""],
    [t("accounts.panel.lastRefresh"), ago(account.last_refresh, now)],
  ];
  return facts.filter(([, value]) => value);
}

function Actions(props: AccountProps) {
  const { row, rows, writes, quota } = props;
  const isAvailable = useAvailable();
  const connect = useConnectAccount();
  const only = new Set([row.key]);
  const isOn = !row.account.disabled;
  const { icon, ...check } = quotaCheck(props);
  return (
    // The row centres the switch, which is shorter than the buttons beside it.
    <HStack gap={2} vAlign="center">
      {row.view.state.state === "signIn" && canConnect(row.provider) ? (
        <Button
          label={t("accounts.actions.signIn")}
          icon={<Icon icon={icons.signIn} size="sm" />}
          variant="secondary"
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
    </HStack>
  );
}

export function AccountDetails({
  held,
  onClose,
  ...props
}: AccountProps & { held: HeldDraft; onClose: () => void }) {
  const { row, writes, now } = props;
  const message = row.view.ready ? "" : upstreamMessage(row.account);
  const minutes = recentMinutes([row.buckets]);
  return (
    <Details
      title={row.name}
      state={<AccountState row={row} now={now} />}
      note={nextOf(row.view, row.account)}
      actions={<Actions {...props} />}
      facts={[
        ...accountFacts(row, now),
        [
          minutes ? t("accounts.panel.recent", { minutes }) : t("accounts.columns.requests"),
          <VStack key="requests" gap={1} hAlign="start">
            {row.buckets
              ? t("accounts.panel.requests", {
                  total: sum(row.buckets.total),
                  failed: sum(row.buckets.failed),
                })
              : t("app.quota.notReported")}
            {row.account.auth_index && (
              <Link href={logsHref({ filter: accountFilter(row.account.auth_index) })}>
                {t("providers.panel.viewRequests")}
              </Link>
            )}
          </VStack>,
        ],
      ]}
      record={
        <VStack gap={roles.gap.card}>
          {message && <UpstreamReply message={message} />}
          <Cooling row={row} now={now} />
          <Quota {...props} />
          <Divider />
          <AccountFields row={row} writes={writes} held={held} />
        </VStack>
      }
      onClose={onClose}
    />
  );
}
