// The accounts that need a look, by name and grouped by what they ask of the operator: who, why,
// and at the end of the row the one thing that answers it (a button, a time, or the quota used).
import type { ReactNode } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Heading, Text } from "@astryxdesign/core/Text";
import { LowQuota, percentUsed, reasonLine } from "../../components/AccountFacts.tsx";
import { recoveryOf, statusOf } from "../../components/accountWords.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { stepIcon, stepName } from "../../components/steps.ts";
import type { Row } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import { stepOf, type Step } from "../../lib/triage.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { firstRows } from "./summary.ts";

/** Past this many a group says how many it has and links to all of them. */
const SHOWN = 8;

/** The groups this page lists; accounts that serve, or were switched off, need no look. */
const listed = ["act", "wait", "low"] as const satisfies readonly Step[];

/** `npm run measure` checks that a link in here, or the calm line, is in the first screen. */
const ANSWER_ID = "overview-attention";

const accountHref = (row: Row) => `#accounts/${encodeURIComponent(row.id)}`;

function Wait({ row, now }: { row: Row; now: number }) {
  const { first, second } = recoveryOf(row.view, now);
  return (
    <VStack gap={0} hAlign="end">
      <Text type={roles.textType.body} hasTabularNumbers textWrap="nowrap">
        {first}
      </Text>
      <Text type={roles.textType.supporting} color="secondary" textWrap="nowrap">
        {second}
      </Text>
    </VStack>
  );
}

function Used({ used }: { used: number }) {
  const isPhone = useMediaQuery(layout.phone);
  if (isPhone)
    return (
      <Text type={roles.textType.body} hasTabularNumbers>
        {percentUsed(used)}
      </Text>
    );
  return (
    <VStack width={layout.windowBar}>
      <LowQuota used={used} />
    </VStack>
  );
}

function End({ row, now, connect }: { row: Row; now: number; connect: () => void }) {
  const { sub, state } = row.view;
  switch (stepOf(row.view)) {
    case "act":
      return state.state === "signIn" ? (
        <Button label={t("triage.row.signIn")} size="sm" onClick={connect} />
      ) : (
        <Button label={t("triage.row.why")} size="sm" href={accountHref(row)} />
      );
    case "wait":
      return <Wait row={row} now={now} />;
    case "low":
      return sub?.kind === "low" ? <Used used={sub.used} /> : null;
    default:
      return null;
  }
}

/** The state and why; the heading of the low group already says "Low quota". */
function line(row: Row, now: number) {
  const reason = reasonLine(row, now);
  if (row.view.low) return reason;
  const state = statusOf(row.view);
  return reason ? t("triage.row.line", { state, reason }) : state;
}

function Group({ step, count, children }: { step: Step; count?: number; children: ReactNode }) {
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="center">
        <Icon {...stepIcon(step)} size="sm" />
        <Heading level={roles.heading.card}>{stepName(step)}</Heading>
        {count !== undefined && <Badge variant="neutral" label={String(count)} />}
      </HStack>
      {children}
    </VStack>
  );
}

function Accounts({ rows, now, connect }: { rows: Row[]; now: number; connect: () => void }) {
  return (
    <List hasDividers edge="outset">
      {rows.map((row) => (
        <ListItem
          key={row.key}
          data-account={row.id}
          href={accountHref(row)}
          label={
            <Text type={roles.textType.body} maxLines={1}>
              {row.name}
            </Text>
          }
          description={
            <Text type={roles.textType.supporting} color="secondary" maxLines={2}>
              {line(row, now)}
            </Text>
          }
          startContent={<Icon icon={providerIcon(row.provider)} size="sm" color="secondary" />}
          endContent={<End row={row} now={now} connect={connect} />}
        />
      ))}
    </List>
  );
}

/** Nothing to do: said once, in place of the first group. */
function Calm() {
  return (
    <HStack gap={2} vAlign="center" id={`${ANSWER_ID}-clear`}>
      <Icon icon="success" size="sm" color="success" />
      <Text type={roles.textType.body}>{t("overview.now.calm")}</Text>
    </HStack>
  );
}

export function Work({
  groups,
  counts,
  held,
  now,
  connect,
}: {
  groups: Map<Step, Row[]>;
  /** The accounts of each group by their state now; `groups` may hold one in its earlier place. */
  counts: Record<Step, number>;
  /** The accounts that stay listed whatever their place: focus is on them. */
  held: readonly string[];
  now: number;
  connect: () => void;
}) {
  return (
    <VStack gap={roles.gap.section} id={ANSWER_ID}>
      {!counts.act && <Calm />}
      {listed.map((step) => {
        const rows = groups.get(step) ?? [];
        if (!rows.length) return null;
        return (
          <Group key={step} step={step} count={counts[step]}>
            <Accounts rows={firstRows(rows, SHOWN, held)} now={now} connect={connect} />
            {rows.length > SHOWN && (
              <Link href={step === "low" ? "#accounts?show=low" : "#accounts"}>
                {t("overview.now.showAll", { count: counts[step] })}
              </Link>
            )}
          </Group>
        );
      })}
    </VStack>
  );
}

/** Three rows of a list's size while it loads, also in the providers' card. */
export function LoadingList({ hasSecondLine = false }: { hasSecondLine?: boolean }) {
  return (
    <List
      hasDividers={hasSecondLine}
      edge="outset"
      aria-busy
      aria-label={t("overview.page.loading")}
    >
      {[0, 1, 2].map((i) => (
        <ListItem
          key={i}
          label={
            <Skeleton
              width={layout.valueSkeleton.width}
              height={layout.valueSkeleton.height}
              index={i}
            />
          }
          description={hasSecondLine && <Text type={roles.textType.supporting}>{"\u00a0"}</Text>}
        />
      ))}
    </List>
  );
}

export function LoadingWork() {
  return (
    <Group step="act">
      <LoadingList hasSecondLine />
    </Group>
  );
}
