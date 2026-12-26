// A tile per provider, each a link to its accounts.
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Heading, Text } from "@astryxdesign/core/Text";
import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import { Spark } from "../../../components/charts/index.ts";
import { icons } from "../../../components/icons.ts";
import { Bone, BoneLine } from "../../../components/LineSkeleton.tsx";
import { providerIcon } from "../../../components/ProviderIcon.tsx";
import { accountsHref } from "../../../lib/accountRows.ts";
import { t } from "../../../lib/i18n.ts";
import { roughSpan } from "../../../lib/time.ts";
import { barVariant } from "../../../lib/triage.ts";
import { layout } from "../../../themes/site/layout.ts";
import { roles } from "../../../themes/site/roles.ts";
import type { Provider, Requests } from "./facts.ts";
import { Section } from "./Section.tsx";

const styles = stylex.create({ failed: { color: colorVars["--color-text-error"] } });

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

function QuotaLine({ provider: { left } }: { provider: Provider }) {
  if (left === null) return <Text color="secondary">—</Text>;
  return (
    <HStack gap={2} vAlign="center" wrap="nowrap">
      <StackItem size="fill">
        <ProgressBar
          label={t("overview.providers.quota")}
          isLabelHidden
          value={left}
          max={100}
          variant={barVariant(100 - left)}
        />
      </StackItem>
      <Text type="supporting" hasTabularNumbers>
        {t("accounts.table.percent", { left })}
      </Text>
    </HStack>
  );
}

/** The period's failures, on their own line so that every tile has as many lines. */
function Failed({ requests }: { requests: Requests | null }) {
  const count = requests?.failed;
  return (
    <Text
      type="supporting"
      color="secondary"
      maxLines={1}
      hasTabularNumbers
      xstyle={count ? styles.failed : undefined}
    >
      {count === undefined ? "\u00a0" : t("overview.tile.failed", { count })}
    </Text>
  );
}

/** The tile's parts, so that the one on its way has the same ones. */
function TileBody(props: {
  icon: ReactNode;
  name: ReactNode;
  count: ReactNode;
  quota: ReactNode;
  next: ReactNode;
  requests: ReactNode;
  failed: ReactNode;
  bars: ReactNode;
}) {
  return (
    // The bars stand on the tile's foot, level across a row where a name wraps.
    <VStack gap={2} height="100%" vAlign="between">
      <VStack gap={2}>
        <HStack gap={2} vAlign="center">
          {props.icon}
          <StackItem size="fill">
            <Heading level={4} accessibilityLevel={3}>
              {props.name}
            </Heading>
          </StackItem>
        </HStack>
        <Heading level={2} accessibilityLevel={4}>
          {props.count}
        </Heading>
        {props.quota}
        <Text type="supporting" color="secondary" maxLines={1}>
          {props.next}
        </Text>
      </VStack>
      <VStack gap={1}>
        <Text type="supporting" maxLines={1} hasTabularNumbers>
          {props.requests}
        </Text>
        {props.failed}
        {props.bars}
      </VStack>
    </VStack>
  );
}

function Tile({ provider: p, now }: { provider: Provider; now: number }) {
  const next = nextLine(p, now);
  return (
    <ClickableCard
      label={nameOf(p, next)}
      href={accountsHref({ provider: p.id })}
      padding={roles.card.padding}
      height="100%"
    >
      <TileBody
        icon={<Icon icon={providerIcon(p.id)} size="sm" color="secondary" />}
        name={p.name}
        count={`${p.ready ?? "—"} / ${p.total}`}
        quota={<QuotaLine provider={p} />}
        next={next ?? "\u00a0"}
        requests={p.requests ? t("overview.tile.requests", { count: p.requests.total }) : "—"}
        failed={<Failed requests={p.requests} />}
        bars={<Spark traffic={p.requests?.buckets ?? null} />}
      />
    </ClickableCard>
  );
}

function LoadingTile({ index }: { index: number }) {
  return (
    <Card padding={roles.card.padding} height="100%">
      <TileBody
        icon={<Bone width={layout.smallIcon} height={layout.smallIcon} radius={2} />}
        name={<BoneLine index={index} />}
        count={<BoneLine index={index} />}
        quota={
          <Text type="supporting">
            <BoneLine width="100%" index={index} />
          </Text>
        }
        next={<BoneLine index={index} />}
        requests={<BoneLine index={index} />}
        failed={
          <Text type="supporting">
            <BoneLine index={index} />
          </Text>
        }
        bars={<Bone width="100%" height={layout.spark.height} radius={1} index={index} />}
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
