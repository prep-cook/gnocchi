// The side column: which providers can serve, and the traffic of the last 200 minutes.
import { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { CardHeading } from "../../components/CardHeading.tsx";
import { TrafficChart } from "../../components/charts/index.ts";
import { icons } from "../../components/icons.ts";
import { familyName } from "../../components/keyFamilies.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { label, type Buckets } from "../../lib/credentials.ts";
import { currentLocale, t } from "../../lib/i18n.ts";
import { joinHan } from "../../lib/words.ts";
import { roles } from "../../themes/site/roles.ts";
import { failures, type KeyFamily, type Provider } from "./summary.ts";
import { LoadingList } from "./Work.tsx";

function ProviderRow({
  provider,
  name,
  href,
  ready,
  total,
}: {
  provider: string;
  name: string;
  href: string;
  /** null while nothing says what the keys do. */
  ready: number | null;
  total: number;
}) {
  return (
    <ListItem
      href={href}
      label={name}
      startContent={<Icon icon={providerIcon(provider)} size="sm" color="secondary" />}
      endContent={
        <Text type={roles.textType.body} color="secondary" hasTabularNumbers>
          {ready === null
            ? t("overview.providers.unknown", { total })
            : t("overview.providers.readyOf", { ready, total })}
        </Text>
      }
    />
  );
}

/** Each provider's accounts, then each family of provider keys, with how many can serve. */
export function ProvidersCard({
  providers,
  keys,
  isLoading,
}: {
  providers: Provider[];
  keys: KeyFamily[];
  isLoading: boolean;
}) {
  return (
    <Card padding={roles.card.padding}>
      <VStack gap={2}>
        <CardHeading title={t("overview.providers.heading")} icon={icons.all} />
        {isLoading ? (
          <LoadingList />
        ) : (
          <List density="compact" edge="outset">
            {providers.map((p) => (
              <ProviderRow
                key={p.provider}
                {...p}
                name={label(p.provider)}
                href={`#accounts?provider=${encodeURIComponent(p.provider)}`}
              />
            ))}
            {keys.map(({ family, ready, total }) => (
              <ProviderRow
                key={`keys:${family}`}
                ready={ready}
                total={total}
                provider={family}
                name={joinHan(t("overview.providers.keys", { provider: familyName(family) }))}
                href={`#accounts?view=providers&provider=${family}&list=all`}
              />
            ))}
          </List>
        )}
      </VStack>
    </Card>
  );
}

const NO_BUCKETS: Buckets = { total: [], failed: [] };
/** The server writes a bucket as "14:50-15:00"; a range takes an en dash. */
const span = (time: string) => time.replace("-", "–");

/** One decimal, rounded up so any failure reads at least 0.1 %; only all failed reads 100 %. */
function percent(failed: number, total: number) {
  const shown = failed === total ? 1 : Math.min(0.999, Math.ceil((failed / total) * 1000) / 1000);
  return new Intl.NumberFormat(currentLocale(), {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(shown);
}

/** The totals under the heading; the failed share is what the chart cannot be read for. */
function totals(traffic: Buckets) {
  const { total, failed } = failures(traffic);
  return total
    ? t("overview.chart.total", { total, share: percent(failed, total) })
    : t("overview.chart.none");
}

/** The chart in one sentence: the totals, then the busiest ten minutes. */
function conclusion(traffic: Buckets, times: string[]) {
  const { total, failed } = failures(traffic);
  if (!total) return t("overview.chart.none");
  const peak = Math.max(...traffic.total);
  const at = traffic.total.indexOf(peak);
  return t("overview.chart.summary", { total, failed, peak, time: span(times[at] ?? "") });
}

/** Traffic that did not load and is not in the numbers above, and the way to read it again. */
function Missing({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <HStack gap={2} vAlign="center" wrap="nowrap">
      <StackItem size="fill">
        <Text type={roles.textType.supporting} color="secondary">
          {text}
        </Text>
      </StackItem>
      {retry && (
        <Button
          label={t("app.read.retry")}
          variant={roles.rowAction.variant}
          size={roles.rowAction.size}
          onClick={retry}
        />
      )}
    </HStack>
  );
}

/**
 * Requests per ten-minute bucket with failures on top. `traffic` is undefined while loading and
 * null when no history was reported; `isUnread` says the accounts did not load (the page's error
 * has the retry), and `retryKeys` is given when the provider keys' traffic did not.
 */
export function TrafficCard({
  traffic,
  times,
  isUnread,
  retryKeys,
}: {
  traffic: Buckets | null | undefined;
  times: string[];
  isUnread: boolean;
  retryKeys?: () => void;
}) {
  const categories = useMemo(
    () => times.map((time) => ({ tick: time.split("-")[0] ?? "", full: span(time) })),
    [times],
  );
  return (
    <Card padding={roles.card.padding}>
      <VStack gap={roles.gap.card}>
        <CardHeading
          icon={icons.traffic}
          title={t("overview.chart.heading")}
          description={traffic ? totals(traffic) : t("overview.chart.window")}
          actions={
            <Button
              label={t("overview.chart.usage")}
              variant={roles.rowAction.variant}
              size={roles.rowAction.size}
              endContent={<Icon icon={ChevronRight} />}
              href="#activity"
            />
          }
        />
        {traffic === null ? (
          !isUnread && (
            <EmptyState
              title={t("overview.chart.notReported")}
              headingLevel={roles.heading.inCard}
              isCompact
            />
          )
        ) : (
          <TrafficChart
            categories={categories}
            buckets={traffic ?? NO_BUCKETS}
            names={{ requests: t("overview.chart.requests"), failed: t("overview.chart.failed") }}
            label={t("overview.chart.label")}
            summary={traffic ? conclusion(traffic, times) : t("overview.page.loading")}
            loading={!traffic}
          />
        )}
        {isUnread && <Missing text={t("overview.chart.accountsMissing")} />}
        {retryKeys && <Missing text={t("overview.chart.keysMissing")} retry={retryKeys} />}
      </VStack>
    </Card>
  );
}
