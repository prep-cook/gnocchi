// How the lists grouped by lib/triage.ts write one account: its state with the time it comes back,
// why, and its two quota windows with their numbers in one column.
import * as stylex from "@stylexjs/stylex";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import type { Row } from "../lib/accountRows.ts";
import type { Bar } from "../lib/credentials.ts";
import { currentLocale, t } from "../lib/i18n.ts";
import { roughSpan } from "../lib/time.ts";
import { barVariant, stepLook, stepOf } from "../lib/triage.ts";
import { roles } from "../themes/site/roles.ts";
import { reasonOf, statusOf } from "./accountWords.ts";
import { quotaWhy } from "./QuotaWindow.tsx";
import { StatusLamp } from "./StatusLamp.tsx";

const styles = stylex.create({
  // The window's name, its bar, and the percent in a slot as wide as "100%".
  quota: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr) 2.75em",
    columnGap: "var(--spacing-2)",
    rowGap: "var(--spacing-1)",
    alignItems: "center",
  },
  unnamed: { gridTemplateColumns: "minmax(0, 1fr) 2.75em" },
  number: { textAlign: "end" },
  absent: { gridColumn: "2 / -1" },
});

/** Why the account is in its state, or what still limits one that serves; "" when all is well. */
export function reasonLine(row: Row, now: number) {
  const { view, account } = row;
  switch (stepOf(view)) {
    case "act":
    case "wait":
      return reasonOf(view, account);
    case "low":
      return resetLine(row, now) || reasonOf(view, account);
    default:
      return view.state.modelsCooling
        ? t("accounts.row.modelsCooling", { count: view.state.modelsCooling })
        : "";
  }
}

/** When the window that is running out resets; "" when the server does not say. */
function resetLine({ view }: Row, now: number) {
  const which = view.sub?.kind === "low" ? view.sub.window : null;
  if (which !== "session" && which !== "weekly") return "";
  const bar = view[which];
  const reset = "window" in bar ? Date.parse(bar.window.reset) : NaN;
  return reset > now
    ? t("triage.row.windowReset", { window: windowName(which), time: roughSpan(reset - now) })
    : "";
}

const windowName = (which: "session" | "weekly") =>
  which === "session" ? t("accounts.columns.session") : t("accounts.columns.weekly");

/** The account's lamp and state, with the wait after it when the account comes back by itself. */
export function StateWord({ row, now }: { row: Row; now: number }) {
  const { until } = row.view.state;
  const state = statusOf(row.view);
  return (
    <HStack gap={2} vAlign="center" wrap="nowrap">
      <StatusLamp status={stepLook[stepOf(row.view)].status} label={state} isLabelHidden />
      <Text type={roles.textType.body} maxLines={1} hasTabularNumbers>
        {until && until > now
          ? t("triage.row.back", { state, time: roughSpan(until - now) })
          : state}
      </Text>
    </HStack>
  );
}

/** A window's use as the current locale writes it. */
export const percentUsed = (used: number) =>
  new Intl.NumberFormat(currentLocale(), { style: "percent" }).format(used / 100);

const usedOf = (bar: Bar) => ("window" in bar ? bar.window.used : null);

function Percent({ used }: { used: number }) {
  return (
    <Text
      type={roles.textType.supporting}
      color="secondary"
      hasTabularNumbers
      xstyle={styles.number}
    >
      {percentUsed(used)}
    </Text>
  );
}

/**
 * A window's bar and percent, or why there is no number: a bar would say 0 %. Numbers kept past a
 * refused sign-in are greyed.
 */
function Used({ label, bar }: { label: string; bar: Bar }) {
  const used = usedOf(bar);
  if (used === null)
    return (
      <Text type={roles.textType.supporting} color="secondary" maxLines={1} xstyle={styles.absent}>
        {quotaWhy("why" in bar ? bar.why : "notReported")}
      </Text>
    );
  return (
    <>
      <ProgressBar
        label={label}
        isLabelHidden
        value={used}
        variant={barVariant(used)}
        isDisabled={"window" in bar && bar.staleFor !== null}
      />
      <Percent used={used} />
    </>
  );
}

/** Both windows, one line each, or the one reason there are no numbers. */
export function QuotaLines({ row }: { row: Row }) {
  const { session, weekly } = row.view;
  if ("why" in session && "why" in weekly)
    return (
      <Text type={roles.textType.supporting} color="secondary">
        {quotaWhy(session.why)}
      </Text>
    );
  return (
    <VStack xstyle={styles.quota}>
      {(["session", "weekly"] as const).map((which) => (
        <Line key={which} label={windowName(which)} bar={row.view[which]} />
      ))}
    </VStack>
  );
}

function Line({ label, bar }: { label: string; bar: Bar }) {
  return (
    <>
      <Text type={roles.textType.supporting} color="secondary" textWrap="nowrap">
        {label}
      </Text>
      <Used label={label} bar={bar} />
    </>
  );
}

/** How full the window is that puts the account in "low quota", beside a line that names it. */
export function LowQuota({ used }: { used: number }) {
  return (
    <VStack xstyle={[styles.quota, styles.unnamed]}>
      <ProgressBar
        label={t("triage.columns.quota")}
        isLabelHidden
        value={used}
        variant={barVariant(used)}
      />
      <Percent used={used} />
    </VStack>
  );
}

/** Both windows in words, for a phone's row; "" without numbers. */
export function quotaWords({ view }: Row) {
  return (["session", "weekly"] as const)
    .flatMap((which) => {
      const used = usedOf(view[which]);
      return used === null ? [] : [t("triage.row.window", { window: windowName(which), used })];
    })
    .join(t("triage.row.join"));
}
