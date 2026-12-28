// The cost view of Usage (`#activity?tab=cost[&days=7|90][&by=client_key|model]`): what the usage
// would cost, on which day, and who or what used it.
import type { ReactNode } from "react";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Link } from "@astryxdesign/core/Link";
import { Selector } from "@astryxdesign/core/Selector";
import { Heading, Text } from "@astryxdesign/core/Text";
import { useClientKeys } from "../../app/serverQueries.ts";
import { useHashParams } from "../../app/useHashRoute.ts";
import { DailyCost } from "../../components/charts/index.ts";
import { icons } from "../../components/icons.ts";
import { BoneLine } from "../../components/LineSkeleton.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { Titled } from "../../components/Titled.tsx";
import { useHasPanelRoom } from "../../components/useHasPanelRoom.ts";
import type { UsageCosts } from "../../lib/api/observability.ts";
import { compact } from "../../lib/compact.ts";
import { currentLocale, t } from "../../lib/i18n.ts";
import { dateWords } from "../../lib/time.ts";
import { roles } from "../../themes/site/roles.ts";
import {
  cachedShare,
  costWords,
  daysOf,
  DEFAULT_RANGE,
  groupOf,
  groups,
  groupWords,
  missingCost,
  rangeOf,
  ranges,
  tokensOf,
  type Group,
} from "./cost.ts";
import { CostTable } from "./CostTable.tsx";
import { useCosts } from "./queries.ts";

/** The days the view covers, in the title row. */
export function RangeFilter() {
  const [params, setParams] = useHashParams();
  return (
    <Selector
      label={t("usage.cost.range")}
      isLabelHidden
      value={String(rangeOf(params.days))}
      onChange={(days) =>
        setParams({ days: days === String(DEFAULT_RANGE) ? undefined : days }, "replace")
      }
      options={ranges.map((days) => ({
        value: String(days),
        label: t("usage.cost.lastDays", { days }),
      }))}
    />
  );
}

/** One figure in a card, as a tile of the Overview draws it. */
function Figure({
  icon,
  name,
  children,
}: {
  icon: IconProps["icon"];
  name: string;
  children: ReactNode;
}) {
  return (
    <Card padding={roles.card.padding} height="100%">
      <VStack gap={2}>
        <Titled icon={icon}>
          <Heading level={4} accessibilityLevel={2}>
            {name}
          </Heading>
        </Titled>
        <Heading level={2} accessibilityLevel={3}>
          {children}
        </Heading>
      </VStack>
    </Card>
  );
}

function cachedWords(sums: UsageCosts) {
  const share = cachedShare(sums);
  return share === null ? "—" : t("usage.sources.percent", { n: share });
}

/** What the amount leaves out. The line keeps its place without it, so the chart below stays put. */
const leftWords = ({ unpriced_tokens: tokens }: UsageCosts) =>
  tokens ? t("usage.cost.left", { tokens: compact(tokens) }) : "\u00a0";

/** The sums of the whole period, over what the amount is and what it leaves out. */
function Figures({ sums }: { sums: UsageCosts | undefined }) {
  const hasRoom = useHasPanelRoom();
  const busy = sums
    ? {}
    : ({
        role: "status",
        "aria-busy": true,
        "aria-label": t("app.read.loading", { what: t("usage.cost.what") }),
      } as const);
  return (
    <VStack gap={roles.gap.heading} {...busy}>
      <Grid columns={hasRoom ? 4 : 2} gap={roles.gap.card}>
        <Figure icon={icons.cost} name={t("usage.cost.estimated")}>
          {sums ? costWords(sums) : <BoneLine />}
        </Figure>
        <Figure icon={icons.tokens} name={t("usage.cost.tokens")}>
          {sums ? compact(tokensOf(sums)) : <BoneLine index={1} />}
        </Figure>
        <Figure icon={icons.requests} name={t("usage.traffic.requests")}>
          {sums ? sums.requests.toLocaleString(currentLocale()) : <BoneLine index={2} />}
        </Figure>
        <Figure icon={icons.cached} name={t("usage.cost.cached")}>
          {sums ? cachedWords(sums) : <BoneLine index={3} />}
        </Figure>
      </Grid>
      <VStack gap={1}>
        <HStack gap={2} wrap="wrap">
          <Text type={roles.textType.supporting} color="secondary">
            {sums ? t("usage.cost.note", { date: dateWords(sums.prices_as_of) }) : <BoneLine />}
          </Text>
          <Link isStandalone type={roles.textType.supporting} href="#models">
            {t("usage.cost.seePrices")}
          </Link>
        </HStack>
        <Text type={roles.textType.supporting} color="secondary">
          {sums ? leftWords(sums) : <BoneLine index={1} />}
        </Text>
      </VStack>
    </VStack>
  );
}

function GroupChoice({ group }: { group: Group }) {
  const [, setParams] = useHashParams();
  return (
    <SegmentedControl
      label={t("usage.cost.groupBy")}
      value={group}
      onChange={(by) => setParams({ by: by === "provider" ? undefined : by }, "replace")}
    >
      {groups.map((value) => (
        <SegmentedControlItem key={value} value={value} label={groupWords[value]()} />
      ))}
    </SegmentedControl>
  );
}

function Breakdown({
  costs,
  failure,
  group,
  keys,
}: {
  costs: UsageCosts | undefined;
  /** Why there are no `costs`; another grouping can still be chosen. */
  failure: ReturnType<typeof useCosts>["groupFailure"];
  group: Group;
  keys: ReturnType<typeof useClientKeys>;
}) {
  // A key's row is named once its name can be known.
  const isNamed = group !== "client_key" || !keys.isPending;
  return (
    <VStack gap={roles.gap.heading}>
      <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
        <Titled icon={icons.accounts}>
          <Heading level={3} accessibilityLevel={2}>
            {t("usage.cost.breakdown")}
          </Heading>
        </Titled>
        <GroupChoice group={group} />
      </HStack>
      {failure && <ReadError what={t("usage.cost.what")} {...failure} />}
      {costs?.rows.length === 0 && (
        <EmptyState
          icon={<Icon icon={icons.requests} size="lg" />}
          title={t("usage.traffic.noRequests")}
          headingLevel={roles.heading.card}
          isCompact
        />
      )}
      {!failure && costs?.rows.length !== 0 && (
        <CostTable costs={isNamed ? costs : undefined} group={group} keys={keys.data?.resources} />
      )}
    </VStack>
  );
}

export function Cost() {
  const [params] = useHashParams();
  const group = groupOf(params.by);
  const { perDay, perGroup, failure, groupFailure } = useCosts(rangeOf(params.days), group);
  const keys = useClientKeys({ enabled: group === "client_key" });
  // A read that failed without an earlier answer leaves nothing to draw, not a skeleton for ever.
  const isDrawn = !!perDay || !failure;
  return (
    <>
      {failure && <ReadError what={t("usage.cost.what")} {...failure} />}
      {group === "client_key" && keys.isError && (
        <ReadError
          what={t("keys.page.what")}
          error={keys.error}
          retry={() => void keys.refetch()}
        />
      )}
      {isDrawn && (
        <>
          <Figures sums={perDay} />
          <DailyCost
            days={perDay ? daysOf(perDay) : null}
            missing={perDay && missingCost(perDay)}
          />
          <Breakdown costs={perGroup} failure={groupFailure} group={group} keys={keys} />
        </>
      )}
    </>
  );
}
