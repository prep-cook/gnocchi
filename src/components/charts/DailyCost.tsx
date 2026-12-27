// The cost of each day as bars, then the same numbers as a table for a screen reader.
import { Table } from "@astryxdesign/core/Table";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { t } from "../../lib/i18n.ts";
import { icons } from "../icons.ts";
import { usePlots } from "./loadPlots.ts";
import { PlotBox } from "./PlotBox.tsx";

/** One day's bar. `amount` is only its height; `cost` and `tokens` are the figures in words. */
export type CostDay = { tick: string; date: string; amount: number; cost: string; tokens: string };

/** `days` null: still on their way. `isUnused`: they hold no request, not only no known price. */
export function DailyCost({ days, isUnused }: { days: CostDay[] | null; isUnused: boolean }) {
  const plots = usePlots(days !== null);
  const title = isUnused ? t("usage.traffic.noRequests") : t("usage.cost.noPrices");
  const empty = days?.every((day) => !day.amount) && { icon: icons.cost, title };
  return (
    <>
      <PlotBox icon={icons.cost} name={t("usage.cost.perDay")} empty={empty || undefined}>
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
