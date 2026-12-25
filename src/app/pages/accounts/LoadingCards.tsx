// Cards on their way: the real card's heading and columns over grey lines.
import { VStack } from "@astryxdesign/core/Layout";
import { Bone, LineSkeleton } from "../../../components/LineSkeleton.tsx";
import { LoadingTable } from "../../../components/loadingRows.tsx";
import { t } from "../../../lib/i18n.ts";
import { layout } from "../../../themes/site/layout.ts";
import { roles } from "../../../themes/site/roles.ts";
import type { Shape } from "./cells.tsx";
import { columnsOf } from "./columns.tsx";
import { CardFrame, CardHeading } from "./ProviderSection.tsx";
import type { AccountsState } from "./useAccountsPage.ts";

export function LoadingCards({ page, shape }: { page: AccountsState; shape: Shape }) {
  const { name, count } = layout.cardSkeleton;
  const columns = columnsOf({ page, shape, listed: [], name: "" });
  return Array.from({ length: 2 }, (_, i) => (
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
