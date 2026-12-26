// Cards on their way: the real card's heading and columns over grey lines.
import { memo } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { Bone, LineSkeleton } from "../../../components/LineSkeleton.tsx";
import { LoadingTable } from "../../../components/loadingRows.tsx";
import { useIsPainted } from "../../../components/useIsPainted.ts";
import { t } from "../../../lib/i18n.ts";
import { layout } from "../../../themes/site/layout.ts";
import { roles } from "../../../themes/site/roles.ts";
import type { Shape } from "./cells.tsx";
import { columnsOf } from "./columns.tsx";
import { CardFrame, CardHeading } from "./ProviderSection.tsx";
import type { CardsPage } from "./useCardsPage.ts";

type Props = { page: CardsPage; shape: Shape };

function Skeletons({ page, shape }: Props) {
  const { name, count } = layout.cardSkeleton;
  // Without the period the server counts, "Requests" is plain words, with no tooltip.
  const columns = columnsOf({ page: { ...page, minutes: 0 }, shape });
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
        <LoadingTable
          label={t("app.read.loading", { what: t("accounts.page.what") })}
          columns={columns}
          lines={shape.isNarrow ? 2 : 1}
          density={shape.isNarrow ? roles.table.density : "spacious"}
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
