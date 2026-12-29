// The open account: its state, why, what is left of each quota and the switch, then its settings.
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { AccountState } from "../../components/AccountState.tsx";
import { nextOf } from "../../components/accountWords.ts";
import { Details } from "../../components/Details.tsx";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { icons } from "../../components/icons.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { quotaWhy, QuotaWindow } from "../../components/QuotaWindow.tsx";
import { UpstreamReply } from "../../components/UpstreamReply.tsx";
import { VerifyButton } from "../../components/VerifyButton.tsx";
import { groupLabel } from "../../components/windowLabel.ts";
import { routes } from "../../lib/api/routes.ts";
import {
  coolingModels,
  recentMinutes,
  sum,
  upstreamMessage,
  usageOf,
  verifyLink,
} from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { accountFilter, logsHref } from "../../lib/logsHref.ts";
import { quotaErrorText } from "../../lib/quota.ts";
import type { Window } from "../../lib/quotaWindows.ts";
import { canConnect } from "../../lib/signInProviders.ts";
import { stepOf } from "../../lib/triage.ts";
import { ago, roughSpan } from "../../lib/time.ts";
import { roles } from "../../themes/site/roles.ts";
import { AccountFields, type HeldDraft } from "./AccountFields.tsx";
import { useAccountActions, type AccountProps, type Action } from "./AccountMenu.tsx";
import { UsageFacts } from "./UsageFacts.tsx";

type DetailsProps = AccountProps & { now: number };

/** The windows under what they are a limit of, those of the whole account first and without a name. */
function Windows({ row, windows, now }: Pick<DetailsProps, "row" | "now"> & { windows: Window[] }) {
  const staleFor = row.view.staleAt === null ? null : now - row.view.staleAt;
  const names = new Set(windows.map(({ group }) => groupLabel(group)));
  return [...names].map((name) => {
    const drawn = windows
      .filter(({ group }) => groupLabel(group) === name)
      .map((window, i) => <QuotaWindow key={i} window={window} staleFor={staleFor} now={now} />);
    if (!name) return drawn;
    return (
      <VStack key={name} gap={roles.gap.heading} role="group" aria-label={name}>
        <Text weight={roles.textWeight.emphasis}>{name}</Text>
        {drawn}
      </VStack>
    );
  });
}

/**
 * The page to verify the account on: the one the server holds since a request was refused for that,
 * else the one the last quota check was refused with.
 */
function verifyLinkOf({ row, quota }: DetailsProps) {
  const error = quota.limits(row.account)?.error;
  return verifyLink(row.account) ?? (error?.reason === "verify" ? error.link : undefined);
}

/** Every window the provider reported, or why there is none. */
function Quota({ row, quota, writes, now }: DetailsProps) {
  const limits = quota.limits(row.account);
  const windows = limits && "windows" in limits ? limits.windows : [];
  const error = limits?.error;
  const why = error
    ? t("accounts.panel.usageFailed", { error: quotaErrorText(error) })
    : windows.length
      ? ""
      : quotaWhy(row.view.why);
  return (
    <PanelBlock title={t("accounts.columns.left")}>
      <Windows row={row} windows={windows} now={now} />
      {why && (
        <Text type={roles.textType.supporting} color="secondary">
          {why}
        </Text>
      )}
      <UsageFacts row={row} quota={quota} writes={writes} now={now} />
    </PanelBlock>
  );
}

/** The models that cool while the account serves, each with when it is back. */
function Cooling({ row, now }: Pick<DetailsProps, "row" | "now">) {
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

/** The plan, and until when it is paid where the provider tells that. */
function planFact({ row, quota }: DetailsProps) {
  const { plan } = row.view;
  const at = usageOf(quota.limits(row.account))?.subscribedUntil;
  if (!at) return plan;
  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
      {plan && <Text>{plan}</Text>}
      <Text type={roles.textType.supporting} color="secondary">
        {t("accounts.panel.subscribedUntil", { at })}
      </Text>
    </HStack>
  );
}

/** Plan, file and when the token was last renewed, each where it is set. */
function accountFacts(props: DetailsProps) {
  const { row, now } = props;
  const { account } = row;
  const facts: [string, ReactNode][] = [
    [t("accounts.columns.plan"), planFact(props)],
    // Without a document the name is the server's own.
    [t("accounts.panel.file"), account.source === "file" ? account.name : ""],
    [t("accounts.panel.lastRefresh"), ago(account.last_refresh, now)],
  ];
  return facts.filter(([, value]) => Boolean(value));
}

function Actions(props: DetailsProps) {
  const { row, atPress, writes, now } = props;
  const isAvailable = useAvailable();
  const connect = useConnectAccount();
  const { quota, usageReset, models, test, refresh, cooldown, download, remove } =
    useAccountActions({ ...props, wait: props.quota.wait(row.account, now) });
  const only = new Set([row.key]);
  const isOn = !row.account.disabled;
  const state = row.view.state.state;
  const { provider } = row;
  const link = verifyLinkOf(props);
  // One that only waits to be verified is signed in.
  const canSignIn = canConnect(provider) && state !== "verify" && stepOf(row.view) === "act";
  // By place, not by label: the quota check's words change while its button keeps the focus.
  const button = ({ icon, isBusy, ...action }: Action, at?: number) => (
    <Button key={at} {...action} icon={<Icon icon={icon} size="sm" />} isLoading={isBusy} />
  );
  return (
    // The row centres the switch, which is shorter than the buttons beside it.
    <HStack gap={2} vAlign="center" wrap="wrap">
      {link && <VerifyButton link={link} />}
      {canSignIn && (
        <Button
          label={t("accounts.actions.signIn")}
          icon={<Icon icon={icons.signIn} size="sm" />}
          onClick={() => connect(provider)}
        />
      )}
      <Switch
        label={t("accounts.actions.enable")}
        value={isOn}
        isLoading={writes.isBusy(isOn ? "disable" : "enable", only)}
        isDisabled={writes.busy || !isAvailable(routes.batchCredentials)}
        onChange={(on) => writes.setStatus(atPress().rows, only, !on)}
      />
      {!(canSignIn && state === "signIn") && button(quota)}
      {usageReset && button(usageReset)}
      {[models, test, refresh, cooldown].map(button)}
      {/* Wrapped as one, so that the last is never alone on its line. */}
      <HStack gap={2}>{[download, remove].map(button)}</HStack>
    </HStack>
  );
}

export function AccountDetails({
  held,
  onClose,
  ...props
}: DetailsProps & { held: HeldDraft; onClose: () => void }) {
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
        ...accountFacts(props),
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
