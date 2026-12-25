// The traffic charts Overview and Usage share: requests above, failures below on their own scale,
// then the same numbers as a table for a screen reader.
import type { MouseEvent } from "react";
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

/** One measure, one plot. A grey box of the plot's size stands in until data and recharts are in. */
function Plot({ rows, field }: { rows: Bucket[] | null; field: Field }) {
  const plots = usePlots(rows !== null);
  const name = nameOf(field);
  const isShort = field === "failed";
  return (
    <VStack gap={roles.gap.heading}>
      <Titled icon={isShort ? icons.failed : icons.requests}>
        <Heading level={3} accessibilityLevel={2}>
          {name}
        </Heading>
      </Titled>
      <VStack
        role="group"
        aria-label={name}
        xstyle={[focusOutlineStyles.focusWithin, chartPlot.plot, isShort && chartPlot.short]}
        onMouseDownCapture={keepFocus}
      >
        {rows && plots ? (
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
      {rows && (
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
