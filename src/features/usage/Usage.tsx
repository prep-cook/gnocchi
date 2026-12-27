// Usage: the traffic of every source or of the chosen one, and the figures behind it by provider.
// Its second view is the cost (Cost.tsx).
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Heading } from "@astryxdesign/core/Text";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useHashParams } from "../../app/useHashRoute.ts";
import { bucketsOf, Traffic } from "../../components/charts/index.ts";
import { icons } from "../../components/icons.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { Titled } from "../../components/Titled.tsx";
import { accountsHref } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import { familyOfUsage } from "../../lib/providerGroups.ts";
import { periodMinutes } from "../../lib/traffic.ts";
import { roles } from "../../themes/site/roles.ts";
import { Cost, RangeFilter } from "./Cost.tsx";
import { sourceName } from "./sourceName.ts";
import { SourceTable } from "./SourceTable.tsx";
import { trafficOf, type Source } from "./summary.ts";
import { useSources } from "./useSources.ts";

// Selector holds no empty value, so "all providers" has a name of its own.
const ALL = "all";

/** The accounts or the keys the source's requests went through. */
const sourceHref = ({ via, provider }: Source) =>
  accountsHref({ provider: via === "accounts" ? provider : familyOfUsage(provider) });

function SourceFilter({
  rows,
  chosen,
  choose,
}: {
  rows: Source[];
  chosen: Source | undefined;
  choose: (provider?: string) => void;
}) {
  return (
    <Selector
      label={t("usage.sources.source")}
      isLabelHidden
      value={chosen?.key ?? ALL}
      hasSearch
      onChange={(value) => choose(value === ALL ? undefined : value)}
      options={[
        { value: ALL, label: t("usage.sources.all") },
        ...rows.map((s) => ({
          value: s.key,
          label: sourceName(s),
          icon: providerIcon(s.provider),
        })),
      ]}
    />
  );
}

/** The figures by provider, under a heading that names the period they count. */
function Providers({
  rows,
  chosen,
  isEmpty,
}: {
  rows: Source[] | undefined;
  chosen: string;
  isEmpty: boolean;
}) {
  // Every source counts the same buckets, whichever one the chart shows.
  const minutes = periodMinutes(trafficOf(rows ?? [], ""));
  return (
    <VStack gap={roles.gap.heading}>
      <Titled icon={icons.accounts}>
        <Heading level={3} accessibilityLevel={2}>
          {minutes ? t("usage.sources.headingPeriod", { minutes }) : t("usage.sources.heading")}
        </Heading>
      </Titled>
      {isEmpty ? (
        <EmptyState
          icon={<Icon icon={icons.requests} size="lg" />}
          title={t("usage.sources.empty")}
          headingLevel={roles.heading.card}
          isCompact
        />
      ) : (
        <SourceTable rows={rows} chosen={chosen} />
      )}
    </VStack>
  );
}

const COST = "cost";

/** The tabs for the two views. Each has its own filters, which the other does not keep. */
function Views({ isCost }: { isCost: boolean }) {
  const [, setParams] = useHashParams();
  const show = (tab: string) =>
    setParams(
      {
        tab: tab === COST ? tab : undefined,
        provider: undefined,
        days: undefined,
        by: undefined,
      },
      "push",
    );
  return (
    <TabList value={isCost ? COST : "requests"} onChange={show} hasDivider>
      <Tab
        value="requests"
        label={t("usage.traffic.requests")}
        icon={<Icon icon={icons.requests} size="sm" />}
      />
      <Tab value={COST} label={t("usage.cost.title")} icon={<Icon icon={icons.cost} size="sm" />} />
    </TabList>
  );
}

export default function Usage() {
  const [params, setParams] = useHashParams();
  const isCost = params.tab === COST;
  const { rows, reads, isPartial } = useSources(!isCost);
  if (isCost)
    return (
      <PageFrame title={t("usage.page.title")} actions={<RangeFilter />} toolbar={<Views isCost />}>
        <Cost />
      </PageFrame>
    );
  // `provider` names a row, or a provider whose first row it then is.
  const chosen =
    rows?.find((r) => r.key === params.provider) ??
    rows?.find((r) => r.provider === params.provider);
  return (
    <PageFrame
      title={t("usage.page.title")}
      secondary={
        chosen && [
          { label: t("usage.sources.view"), icon: icons.accounts, href: sourceHref(chosen) },
        ]
      }
      actions={
        <SourceFilter
          rows={rows ?? []}
          chosen={chosen}
          choose={(provider) => setParams({ provider }, "replace")}
        />
      }
      toolbar={<Views isCost={false} />}
    >
      {reads.map((read) => (
        <ReadError key={read.what} {...read} />
      ))}
      <Traffic rows={rows ? bucketsOf(trafficOf(rows, chosen?.key ?? "")) : null} />
      <Providers
        rows={rows}
        chosen={chosen?.key ?? ""}
        isEmpty={rows?.length === 0 && !isPartial}
      />
    </PageFrame>
  );
}
