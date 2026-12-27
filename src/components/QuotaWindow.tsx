import { HStack, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import type { QuotaWhy } from "../lib/credentials.ts";
import { money, t } from "../lib/i18n.ts";
import type { Window } from "../lib/quotaWindows.ts";
import { span } from "../lib/time.ts";
import { barVariant } from "../lib/triage.ts";
import { windowLabel } from "./windowLabel.ts";
import { Words } from "./Words.tsx";

const whyText: Record<QuotaWhy, () => string> = {
  notChecked: () => t("app.quota.notChecked"),
  notReported: () => t("app.quota.notReported"),
  readFailed: () => t("app.quota.readFailed"),
  noWindows: () => t("app.quota.noWindows"),
  noSource: () => t("app.quota.noSource"),
};
/** Why a window has no number. */
export const quotaWhy = (why: QuotaWhy) => whyText[why]();

/** The line under the bar: how old kept numbers are, the extra-usage spend, or when it resets. */
function note(window: Window, staleFor: number | null, now: number) {
  if (staleFor !== null) return t("app.quota.old", { age: span(staleFor) });
  const { extra } = window;
  if (extra) {
    const spent = money(extra.spent.amount, extra.spent.currency);
    return extra.limit
      ? t("app.quota.spentOf", { spent, limit: money(extra.limit.amount, extra.limit.currency) })
      : t("app.quota.spentNoLimit", { spent });
  }
  const reset = Date.parse(window.reset);
  return reset > now ? t("app.quota.resetsIn", { time: span(reset - now) }) : "";
}

/**
 * One quota window as Astryx's ProgressBar with its label, percent left and reset time.
 * Numbers kept past a refused sign-in are greyed and dated.
 */
export function QuotaWindow({
  window,
  staleFor,
  now,
}: {
  window: Window;
  /** How old the numbers are when they are kept past a refused sign-in. */
  staleFor: number | null;
  /** The time the reset is counted from: the list's render time, as accountRow's. */
  now: number;
}) {
  const label = windowLabel(window.label);
  const line = note(window, staleFor, now);
  if (window.used === null)
    return (
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Text type="body">{label}</Text>
        <Text type="supporting" color="secondary">
          <Words>{line}</Words>
        </Text>
      </HStack>
    );
  return (
    <VStack gap={1}>
      <ProgressBar
        label={label}
        value={Math.max(0, 100 - window.used)}
        hasValueLabel
        variant={barVariant(window.used)}
        isDisabled={staleFor !== null}
      />
      {line && (
        <Text type="supporting" color="secondary">
          <Words>{line}</Words>
        </Text>
      )}
    </VStack>
  );
}
