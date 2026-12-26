// A tile per provider, each a link to its accounts.
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import { Spark } from "../../../components/charts/index.ts";
import { icons } from "../../../components/icons.ts";
import { Bone, BoneLine } from "../../../components/LineSkeleton.tsx";
import { providerIcon } from "../../../components/ProviderIcon.tsx";
import { accountsHref } from "../../../lib/accountRows.ts";
import { t } from "../../../lib/i18n.ts";
import { roughSpan } from "../../../lib/time.ts";
import { layout } from "../../../themes/site/layout.ts";
import { roles } from "../../../themes/site/roles.ts";
import type { Provider, Requests } from "./facts.ts";
import { Section } from "./Section.tsx";

const styles = stylex.create({
  value: { flexShrink: 0 },
  failed: { color: colorVars["--color-text-error"] },
});

const periodOf = ({ minutes }: Requests) => t("accounts.panel.recent", { minutes });

function nextLine({ next }: Provider, now: number) {
  if (!next) return null;
  const time = roughSpan(next.at - now);
  return next.isRecovery ? t("overview.tile.back", { time }) : t("overview.tile.reset", { time });
}

/** The tile's one accessible name: all it shows. */
function nameOf(p: Provider, next: string | null) {
  const { name, ready, total, left, requests } = p;
  return t("overview.tile.label", {
    name,
    usable:
      ready === null
        ? t("overview.tile.usableUnknown", { total })
        : t("accounts.card.count", { ready, total }),
    quota: left === null ? t("overview.tile.quotaUnknown") : t("overview.tile.quota", { left }),
    next: next ?? t("overview.tile.nextUnknown"),
    requests: requests
      ? t("overview.tile.traffic", {
          counts: t("accounts.panel.requests", { total: requests.total, failed: requests.failed }),
          period: periodOf(requests),
        })
      : t("overview.tile.requestsUnknown"),
  });
}

type Figure = { name: ReactNode; value: ReactNode; isBad?: boolean };

/** What each line says: its name first, its value at the end, the same lines on every tile. */
function figuresOf(p: Provider, now: number): Figure[] {
  const { ready, total, left, next, requests } = p;
  return [
    { name: t("overview.tile.usable"), value: `${ready ?? "—"} / ${total}` },
    {
      name: t("accounts.columns.left"),
      value: left === null ? "—" : t("accounts.table.percent", { left }),
    },
    {
      name: next?.isRecovery ? t("overview.tile.backName") : t("overview.tile.resetName"),
      value: next ? t("overview.tile.in", { time: roughSpan(next.at - now) }) : "—",
    },
    {
      name: t("usage.traffic.requests"),
      value: requests ? t("overview.tile.count", { count: requests.total }) : "—",
    },
    {
      name: t("usage.traffic.failed"),
      value: requests ? failedOf(requests) : "—",
      isBad: !!requests?.failed,
    },
  ];
}

/**
 * The failures, and where there are any their share of the requests, which is 100% only when all
 * failed and never 0%.
 */
function failedOf({ failed, total }: Requests) {
  if (!failed) return t("overview.tile.count", { count: failed });
  const share = failed === total ? 1 : Math.min(0.999, Math.max(0.001, failed / total));
  return t("overview.tile.failedShare", { failed, share });
}

/** The tile's parts, so that the one on its way has the same ones. */
function TileBody(props: { icon: ReactNode; name: ReactNode; figures: Figure[]; bars: ReactNode }) {
  return (
    // The bars stand on the tile's foot, level across a row where a name wraps.
    <VStack gap={3} height="100%" vAlign="between">
      <VStack gap={3}>
        <HStack gap={2} vAlign="center">
          {props.icon}
          <StackItem size="fill">
            <Heading level={4} accessibilityLevel={3}>
              {props.name}
            </Heading>
          </StackItem>
        </HStack>
        <VStack gap={1}>
          {props.figures.map(({ name, value, isBad }, i) => (
            <HStack key={i} gap={2} hAlign="between" vAlign="center" wrap="nowrap">
              <Text type="supporting" color="secondary" maxLines={1}>
                {name}
              </Text>
              <Text type="label" hasTabularNumbers xstyle={[styles.value, isBad && styles.failed]}>
                {value}
              </Text>
            </HStack>
          ))}
        </VStack>
      </VStack>
      {props.bars}
    </VStack>
  );
}

function Tile({ provider: p, now }: { provider: Provider; now: number }) {
  return (
    <ClickableCard
      label={nameOf(p, nextLine(p, now))}
      href={accountsHref({ provider: p.id })}
      padding={roles.card.padding}
      height="100%"
    >
      <TileBody
        icon={<Icon icon={providerIcon(p.id)} size="sm" color="secondary" />}
        name={p.name}
        figures={figuresOf(p, now)}
        bars={<Spark traffic={p.requests?.buckets ?? null} />}
      />
    </ClickableCard>
  );
}

/** The names of a tile's lines; what the third counts down to is not known yet. */
const loadingNames = () => [
  t("overview.tile.usable"),
  t("accounts.columns.left"),
  t("overview.tile.resetName"),
  t("usage.traffic.requests"),
  t("usage.traffic.failed"),
];

function LoadingTile({ index }: { index: number }) {
  return (
    <Card padding={roles.card.padding} height="100%">
      <TileBody
        icon={<Bone width={layout.smallIcon} height={layout.smallIcon} radius={2} />}
        name={<BoneLine index={index} />}
        figures={loadingNames().map((name) => ({ name, value: <BoneLine index={index} /> }))}
        bars={
          <VStack gap={1}>
            <Text type="supporting">
              <BoneLine index={index} />
            </Text>
            <Bone width="100%" height={layout.spark.height} radius={1} index={index} />
            <Text type="supporting">
              <BoneLine width="100%" index={index} />
            </Text>
          </VStack>
        }
      />
    </Card>
  );
}

/** As many as two rows of the widest page. */
const loading = [0, 1, 2, 3, 4, 5];

/** `providers` null: still on their way. */
export function ProviderTiles({ providers, now }: { providers: Provider[] | null; now: number }) {
  const known = providers?.find((p) => p.requests)?.requests;
  const busy = providers
    ? {}
    : ({
        role: "status",
        "aria-busy": true,
        "aria-label": t("app.read.loading", { what: t("overview.providers.title") }),
      } as const);
  return (
    <Section icon={icons.accounts} title={t("overview.providers.title")}>
      <VStack gap={roles.gap.heading} {...busy}>
        <Grid columns={{ minWidth: layout.tileMin, max: 3, repeat: "fill" }} gap={4}>
          {providers
            ? providers.map((p) => <Tile key={p.id} provider={p} now={now} />)
            : loading.map((i) => <LoadingTile key={i} index={i} />)}
        </Grid>
        <Text type="supporting" color="secondary">
          {known
            ? t("overview.providers.notePeriod", { minutes: known.minutes })
            : t("overview.providers.note")}
        </Text>
      </VStack>
    </Section>
  );
}
