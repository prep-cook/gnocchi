// Cards on their way: the real card's heading and columns over grey lines.
import { memo } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { pixel, type TableColumn } from "@astryxdesign/core/Table";
import { DataTable } from "../../../components/DataTable.tsx";
import { Bone, LineSkeleton } from "../../../components/LineSkeleton.tsx";
import { useIsPainted } from "../../../components/useIsPainted.ts";
import { t } from "../../../lib/i18n.ts";
import { layout } from "../../../themes/site/layout.ts";
import type { Shape } from "./cells.tsx";
import { columnsOf } from "./columns.tsx";
import { CardFrame, CardHeading } from "./ProviderSection.tsx";
import type { DrawnItem } from "./useAccountsPage.ts";
import type { CardsPage } from "./useCardsPage.ts";

type Props = { page: CardsPage; shape: Shape };

/** The checkbox column's place, which no selection adds here, so the names start where rows' do. */
const boxPlace: TableColumn<DrawnItem> = {
  key: "selection",
  header: "",
  width: pixel(layout.columns.cardSelect),
  renderCell: () => null,
};

function Skeletons({ page, shape }: Props) {
  const { name, count } = layout.cardSkeleton;
  // Without the period the server counts, "Requests" is plain words, with no tooltip.
  const own = columnsOf({ page: { ...page, minutes: 0 }, shape });
  const columns = shape.isNarrow ? own : [boxPlace, ...own];
  // The first card is there from the first paint; the one below it follows, so that an answer which
  // is in by then does not wait for both.
  return Array.from({ length: useIsPainted() ? 2 : 1 }, (_, i) => (
    <CardFrame key={i} isNarrow={shape.isNarrow}>
      <CardHeading
        isNarrow={shape.isNarrow}
        mark={<Bone width="100%" height="100%" radius={2} />}
        name={<LineSkeleton role="body" width={name} index={i} />}
        summary={<LineSkeleton role="supporting" width={count} index={i} />}
      />
      <VStack paddingBlockStart={3}>
        <DataTable<DrawnItem>
          rows={undefined}
          loadingLabel={t("app.read.loading", { what: t("accounts.page.what") })}
          columns={columns}
          isTwoLines={shape.isNarrow}
          inCard={{ isPhone: shape.isNarrow }}
        />
      </VStack>
    </CardFrame>
  ));
}

/**
 * Built again only where the shape changes. The page changes as the other reads answer, and nothing
 * that a skeleton draws follows it.
 */
export const LoadingCards = memo(Skeletons, (before, after) => before.shape === after.shape);
