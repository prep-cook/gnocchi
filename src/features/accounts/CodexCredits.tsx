// Under a Codex account's windows: its credits, its usage resets, and what credits may be used for.
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Text } from "@astryxdesign/core/Text";
import { icons } from "../../components/icons.ts";
import type { CodexUsage } from "../../lib/codexUsage.ts";
import { codexOf } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { ago } from "../../lib/time.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import type { AccountProps } from "./AccountMenu.tsx";

function balanceText({ isUnlimited, balance }: NonNullable<CodexUsage["credits"]>) {
  if (isUnlimited) return t("accounts.credits.unlimited");
  return balance > 0 ? t("accounts.credits.balance", { balance }) : t("accounts.credits.none");
}

function resetsText(count: number, list: CodexUsage["list"]) {
  if (!count) return t("accounts.credits.none");
  const at = list?.at(0)?.expires ?? Infinity;
  return at < Infinity
    ? t("accounts.resets.nextExpires", { count, at })
    : t("accounts.resets.count", { count });
}

function settingText(allowed: CodexUsage["allowed"], now: number) {
  if (!allowed) return t("accounts.credits.settingUnknown");
  const when = { ago: ago(allowed.at, now) };
  return allowed.value
    ? t("accounts.credits.settingOn", when)
    : t("accounts.credits.settingOff", when);
}

/** Nothing before a check has answered, and no line for what the provider did not say. */
export function CodexCredits({
  row,
  quota,
  writes,
  now,
}: Pick<AccountProps, "row" | "quota" | "writes"> & { now: number }) {
  const codex = codexOf(quota.limits(row.account));
  if (!codex) return null;
  const { credits, resets, list, allowed } = codex;
  return (
    <VStack gap={roles.gap.heading}>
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
              {resetsText(resets, list)}
            </MetadataListItem>
          )}
        </MetadataList>
      )}
      <VStack gap={1}>
        <HStack>
          <Button
            label={t("accounts.actions.creditSetting")}
            icon={<Icon icon={icons.credits} size="sm" />}
            isLoading={writes.isBusy("creditSetting", new Set([row.key]))}
            isDisabled={writes.busy}
            onClick={() => writes.askCodex({ kind: "credits", row })}
          />
        </HStack>
        <Text type={roles.textType.supporting} color="secondary">
          {settingText(allowed, now)}
        </Text>
      </VStack>
    </VStack>
  );
}
