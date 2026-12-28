// The cost of each day as bars, then the same numbers as a table for a screen reader.
import { Table } from "@astryxdesign/core/Table";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { t } from "../../lib/i18n.ts";
import { icons } from "../icons.ts";
import { usePlots } from "./loadPlots.ts";
import { PlotBox } from "./PlotBox.tsx";

/** One day's bar. `amount` is only its height; `cost` and `tokens` are the figures in words. */
export type CostDay = { tick: string; date: string; amount: number; cost: string; tokens: string };

/** `days` null: still on their way. `missing` says why there is no cost to draw; 0 is one. */
export function DailyCost({
  days,
  missing,
}: {
  days: CostDay[] | null;
  missing: string | undefined;
}) {
  const plots = usePlots(days !== null);
  const empty = missing ? { icon: icons.cost, title: missing } : undefined;
  return (
    <>
      <PlotBox icon={icons.cost} name={t("usage.cost.perDay")} empty={empty}>
        {days && plots && <plots.CostPlot days={days} />}
      </PlotBox>
      {days && (
        <VisuallyHidden as="div">
          <Table<CostDay>
            aria-label={t("usage.cost.perDay")}
            data={days}
            columns={[
              { key: "date", header: t("usage.cost.day") },
              { key: "cost", header: t("usage.cost.title") },
              { key: "tokens", header: t("usage.cost.tokens") },
            ]}
            idKey="date"
          />
        </VisuallyHidden>
      )}
    </>
  );
}
