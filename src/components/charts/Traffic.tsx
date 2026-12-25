// The traffic charts Overview and Usage share: requests above, failures below on their own scale,
// then the same numbers as a table for a screen reader.
import type { MouseEvent } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Table } from "@astryxdesign/core/Table";
import { Heading } from "@astryxdesign/core/Text";
import { focusOutlineStyles } from "@astryxdesign/core/utils/focusOutline.stylex";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { t } from "../../lib/i18n.ts";
import { chartPlot } from "../../themes/site/charts.ts";
import { roles } from "../../themes/site/roles.ts";
import { icons } from "../icons.ts";
import { Bone } from "../LineSkeleton.tsx";
import { Titled } from "../Titled.tsx";
import type { Bucket } from "./buckets.ts";
import { usePlots } from "./loadPlots.ts";

/**
 * recharts 3 makes the SVG a tab stop (arrow keys move its tooltip) and focuses an inner layer on
 * click, where the browser draws its own square outline. A pointer press inside the box does not
 * move focus, so that outline never appears; keyboard focus still reaches the chart, and the box
 * draws the Astryx focus ring around it.
 */
function keepFocus(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
}

type Field = "total" | "failed";

const nameOf = (field: Field) =>
  field === "total" ? t("usage.traffic.requests") : t("usage.traffic.failed");

/** Why a plot would be an empty grid: no history at all, no request in it, or no failure. */
function emptyOf(rows: Bucket[], field: Field) {
  if (!rows.length) return { icon: icons.requests, title: t("usage.traffic.noData") };
  if (rows.every((r) => !r.total))
    return { icon: icons.requests, title: t("usage.traffic.noRequests") };
  if (rows.some((r) => r[field])) return undefined;
  return { icon: icons.ready, title: t("usage.traffic.noFailures") };
}

/** One measure, one plot. A grey box of the plot's size stands in until data and recharts are in. */
function Plot({ rows, field }: { rows: Bucket[] | null; field: Field }) {
  const plots = usePlots(rows !== null);
  const name = nameOf(field);
  const isShort = field === "failed";
  const icon = isShort ? icons.failed : icons.requests;
  const empty = rows && emptyOf(rows, field);
  return (
    <VStack gap={roles.gap.heading}>
      <Titled icon={icon}>
        <Heading level={3} accessibilityLevel={2}>
          {name}
        </Heading>
      </Titled>
      <VStack
        role="group"
        aria-label={name}
        hAlign={empty ? "center" : undefined}
        vAlign={empty ? "center" : undefined}
        xstyle={[focusOutlineStyles.focusWithin, chartPlot.plot, isShort && chartPlot.short]}
        onMouseDownCapture={keepFocus}
      >
        {empty ? (
          <EmptyState
            icon={<Icon icon={empty.icon} size="lg" />}
            title={empty.title}
            headingLevel={roles.heading.card}
            isCompact
          />
        ) : rows && plots ? (
          <plots.TrafficPlot rows={rows} field={field} name={name} isShort={isShort} />
        ) : (
          <Bone />
        )}
      </VStack>
    </VStack>
  );
}

/** `rows` null: still on their way. */
export function Traffic({ rows }: { rows: Bucket[] | null }) {
  return (
    <>
      <Plot rows={rows} field="total" />
      <Plot rows={rows} field="failed" />
      {!!rows?.length && (
        <VisuallyHidden as="div">
          <Table<Bucket>
            aria-label={t("usage.traffic.table")}
            data={rows}
            columns={[
              { key: "tick", header: t("usage.traffic.time") },
              { key: "total", header: nameOf("total") },
              { key: "failed", header: nameOf("failed") },
            ]}
            idKey="tick"
          />
        </VisuallyHidden>
      )}
    </>
  );
}
