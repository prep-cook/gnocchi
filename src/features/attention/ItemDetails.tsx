// What a row opens: why, what to do about it, and the provider's own reply.
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { Bone, LineSkeleton } from "../../components/LineSkeleton.tsx";
import { useAvailable } from "../../app/useAvailable.ts";
import { StateText } from "../../components/Titled.tsx";
import { UpstreamReply } from "../../components/UpstreamReply.tsx";
import { VerifyButton } from "../../components/VerifyButton.tsx";
import { routes } from "../../lib/api/routes.ts";
import { buckets, provider, upstreamMessage, verifyLink } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { logsHref } from "../../lib/logsHref.ts";
import { accountsHref, rowId } from "../../lib/accountRows.ts";
import { entryId } from "../../lib/providerGroups.ts";
import { canConnect } from "../../lib/signInProviders.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { fixOf, type AccountItem, type Item, type KeyItem } from "../../lib/attention.ts";
import type { AccountFix } from "./useAccountFix.tsx";
import { accountNote, keyFix, keyNote, nameOf, reasonOf, trafficFacts } from "./words.ts";

/** What brings the account back, then the other thing that can be done about it. */
function AccountActions({ item, fix }: { item: AccountItem; fix: AccountFix }) {
  const isAvailable = useAvailable();
  const connect = useConnectAccount();
  const { account } = item;
  const own = provider(account);
  const kind = fixOf(item);
  const toggle = {
    isLoading: fix.isBusy("switch"),
    isDisabled: !isAvailable(routes.batchCredentials),
  };
  if (kind === "enable")
    return (
      <>
        <Button
          {...toggle}
          label={t("attention.fix.enable")}
          icon={<Icon icon={icons.enable} size="sm" />}
          variant="primary"
          onClick={() => fix.setDisabled(account, false)}
        />
        {canConnect(own) && (
          <Button
            label={t("attention.fix.signIn")}
            icon={<Icon icon={icons.signIn} size="sm" />}
            onClick={() => connect(own)}
          />
        )}
      </>
    );
  return (
    <>
      {kind === "signIn" && (
        <Button
          label={t("attention.fix.signIn")}
          icon={<Icon icon={icons.signIn} size="sm" />}
          variant="primary"
          onClick={() => connect(own)}
        />
      )}
      {kind === "verify" && <VerifyButton link={verifyLink(account)} isPrimary />}
      {kind === "replace" && (
        <Button
          label={t("attention.fix.openAccount")}
          icon={<Icon icon={icons.accounts} size="sm" />}
          variant="primary"
          href={accountsHref({ provider: own, open: rowId(account) })}
        />
      )}
      {(kind === "retry" || kind === "verify") && (
        <Button
          label={t("attention.fix.retry")}
          icon={<Icon icon={icons.resetCooldown} size="sm" />}
          variant={kind === "retry" ? "primary" : "secondary"}
          isLoading={fix.isBusy("retry")}
          isDisabled={!isAvailable(routes.resetCooldown)}
          onClick={() => fix.retry(account)}
        />
      )}
      <Button
        {...toggle}
        label={t("attention.fix.disable")}
        icon={<Icon icon={icons.enable} size="sm" />}
        onClick={() => fix.setDisabled(account, true)}
      />
    </>
  );
}

function KeyActions({ item }: { item: KeyItem }) {
  return (
    <>
      <Button
        label={keyFix(item)}
        icon={<Icon icon={icons.edit} size="sm" />}
        variant="primary"
        href={accountsHref({ provider: item.entry.family, open: entryId(item.entry) })}
      />
      <Button
        label={t("attention.fix.logs")}
        icon={<Icon icon={icons.logs} size="sm" />}
        href={logsHref({ filter: entryId(item.entry) })}
      />
    </>
  );
}

export function ItemDetails({
  item,
  fix,
  onClose,
}: {
  item: Item;
  fix: AccountFix;
  onClose?: () => void;
}) {
  const shared = {
    title: nameOf(item),
    state: <StateText state="attention">{reasonOf(item)}</StateText>,
    onClose,
  };
  if (item.kind === "key")
    return (
      <Details
        {...shared}
        note={keyNote(item)}
        actions={<KeyActions item={item} />}
        facts={trafficFacts(item.entry.traffic)}
      />
    );
  const message = upstreamMessage(item.account);
  return (
    <Details
      {...shared}
      note={accountNote(item)}
      actions={<AccountActions item={item} fix={fix} />}
      facts={trafficFacts(buckets(item.account))}
      record={message && <UpstreamReply message={message} />}
    />
  );
}

/** The details' shape while the list loads, so the list does not grow narrower when they come. */
export const DetailsShape = () => (
  <VStack gap={roles.gap.card}>
    <VStack gap={2}>
      <HStack vAlign="center" minHeight={layout.headerControl}>
        <LineSkeleton role="heading" />
      </HStack>
      <LineSkeleton role="supporting" />
    </VStack>
    <LineSkeleton role="body" width="100%" />
    <Bone width={layout.valueSkeleton.width} height={layout.headerControl} radius={2} />
  </VStack>
);
