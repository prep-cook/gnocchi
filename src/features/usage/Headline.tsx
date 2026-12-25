// The answer to "is something wrong": the totals of the last 200 minutes, then the sources that
// fail, before the chart and the table say how much and when.
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { LineSkeleton } from "../../components/LineSkeleton.tsx";
import { totals } from "../../components/trafficWords.ts";
import { t } from "../../lib/i18n.ts";
import { failures } from "../../lib/traffic.ts";
import { roles } from "../../themes/site/roles.ts";
import { sourceName } from "./sourceName.ts";
import { trafficOf, type Source } from "./summary.ts";

/** Without any traffic there is nothing to say about it. */
function statusOf(total: number, isAlarming: boolean) {
  if (!total) return "info";
  return isAlarming ? "warning" : "success";
}

/** `rows` is undefined while loading; `isPartial` says that they lack traffic. */
export function Headline({ rows, isPartial }: { rows: Source[] | undefined; isPartial: boolean }) {
  if (!rows)
    return (
      <VStack gap={1}>
        <LineSkeleton role="heading" index={0} />
        <LineSkeleton role="body" index={1} />
      </VStack>
    );
  const traffic = trafficOf(rows, "");
  // No source has a history; the chart's card says so.
  if (!traffic) return null;
  const { total } = failures(traffic);
  const failing = rows.filter((r) => r.isFailing);
  const status = statusOf(total, isPartial || failing.length > 0);
  return (
    <VStack gap={1}>
      <HStack gap={2} vAlign="center" wrap="nowrap">
        <Icon icon={status} color={status} size="md" />
        <Heading level={roles.heading.section}>{totals(traffic)}</Heading>
      </HStack>
      {total > 0 && (
        <Text type={roles.textType.body} color="secondary">
          {failing.length
            ? t("usage.now.failing", {
                sources: failing.map(sourceName).join(t("triage.row.join")),
              })
            : t("usage.now.calm")}
        </Text>
      )}
    </VStack>
  );
}
