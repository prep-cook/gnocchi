// The traffic charts of Usage: requests above, failures below on their own scale,
// then the same numbers as a table for a screen reader.
import { Table } from "@astryxdesign/core/Table";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { t } from "../../lib/i18n.ts";
import { icons } from "../icons.ts";
import type { Bucket } from "./buckets.ts";
import { usePlots } from "./loadPlots.ts";
import { PlotBox } from "./PlotBox.tsx";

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

/** One measure, one plot. */
function Plot({ rows, field }: { rows: Bucket[] | null; field: Field }) {
  const plots = usePlots(rows !== null);
  const name = nameOf(field);
  const isShort = field === "failed";
  return (
    <PlotBox
      icon={isShort ? icons.failed : icons.requests}
      name={name}
      empty={rows && emptyOf(rows, field)}
      isShort={isShort}
    >
      {rows && plots && (
        <plots.TrafficPlot rows={rows} field={field} name={name} isShort={isShort} />
      )}
    </PlotBox>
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
            idKey="start"
          />
        </VisuallyHidden>
      )}
    </>
  );
}
