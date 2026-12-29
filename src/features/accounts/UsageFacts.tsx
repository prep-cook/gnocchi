// Under an account's windows: its usage resets, and of a Codex account the credits and what they may
// be used for.
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Text } from "@astryxdesign/core/Text";
import { icons } from "../../components/icons.ts";
import type { AccountUsage } from "../../lib/accountUsage.ts";
import { usageOf } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { ago } from "../../lib/time.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import type { AccountProps } from "./AccountMenu.tsx";

function balanceText({ isUnlimited, balance }: NonNullable<AccountUsage["credits"]>) {
  if (isUnlimited) return t("accounts.credits.unlimited");
  return balance > 0 ? t("accounts.credits.balance", { balance }) : t("accounts.credits.none");
}

/** The line wraps before or after its date, never inside it. */
function Resets({ count, list }: { count: number; list: AccountUsage["list"] }) {
  if (!count) return t("accounts.credits.none");
  const expires = list?.at(0)?.expires ?? Infinity;
  if (expires === Infinity) return t("accounts.resets.count", { count });
  const at = t("accounts.resets.date", { at: expires });
  const [before, after] = t("accounts.resets.nextExpires", { count, at }).split(at);
  return (
    <>
      {before}
      <Text type="inherit" color="inherit" textWrap="nowrap">
        {at}
      </Text>
      {after}
    </>
  );
}

function settingText(allowed: AccountUsage["allowed"], now: number) {
  if (!allowed) return t("accounts.credits.settingUnknown");
  const when = { ago: ago(allowed.at, now) };
  return allowed.value
    ? t("accounts.credits.settingOn", when)
    : t("accounts.credits.settingOff", when);
}

type FactsProps = Pick<AccountProps, "row" | "quota" | "writes"> & { now: number };

function CreditSetting({ row, writes, allowed, now }: Omit<FactsProps, "quota"> & AccountUsage) {
  return (
    <VStack gap={1}>
      <HStack>
        <Button
          label={t("accounts.actions.creditSetting")}
          icon={<Icon icon={icons.credits} size="sm" />}
          isLoading={writes.isBusy("creditSetting", new Set([row.key]))}
          isDisabled={writes.busy}
          onClick={() => writes.askUsage({ kind: "credits", row })}
        />
      </HStack>
      <Text type={roles.textType.supporting} color="secondary">
        {settingText(allowed, now)}
      </Text>
    </VStack>
  );
}

/** Nothing before a check has answered, and no line for what the provider did not say. */
export function UsageFacts({ row, quota, writes, now }: FactsProps) {
  const usage = usageOf(quota.limits(row.account));
  if (!usage) return null;
  const { credits, resets, list, allowed } = usage;
  return (
    <>
      {row.view.onCredits && <Text>{t("accounts.credits.inUseDetail")}</Text>}
      {(credits || resets !== undefined) && (
        <MetadataList columns="single" label={{ position: "start", width: layout.detailLabel }}>
          {credits && (
            <MetadataListItem label={t("accounts.credits.title")}>
              <Text hasTabularNumbers>{balanceText(credits)}</Text>
            </MetadataListItem>
          )}
          {resets !== undefined && (
            <MetadataListItem label={t("accounts.resets.title")}>
              <Resets count={resets} list={list} />
            </MetadataListItem>
          )}
        </MetadataList>
      )}
      {row.provider === "codex" && (
        <CreditSetting row={row} writes={writes} allowed={allowed} now={now} />
      )}
    </>
  );
}
