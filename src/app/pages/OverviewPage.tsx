// Overview: whether the server can serve, what comes back next and what needs a person. A tile per
// provider beside a rail, or over it in a window without room for one; until there is something to
// serve with, the steps to a first request.
import { VStack } from "@astryxdesign/core/Layout";
import { ReadError } from "../../components/ReadError.tsx";
import { useHasPanelRoom } from "../../components/useHasPanelRoom.ts";
import { FirstUse } from "../../features/overview";
import { readPath } from "../../lib/configPath.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { PageFrame } from "../PageFrame.tsx";
import { ProviderTiles } from "./overview/ProviderTiles.tsx";
import { Rail } from "./overview/Rail.tsx";
import { useOverview, type Overview } from "./overview/useOverview.ts";

function Body({ data, hasRoom }: { data: Overview; hasRoom: boolean }) {
  if (data.isUnused) {
    const keys = data.config && readPath(data.config, "access/api-keys", []);
    return <FirstUse hasClientKey={Array.isArray(keys) && keys.length > 0} />;
  }
  if (!data.isLoading && !data.isKnown) return null;
  return (
    <>
      <ProviderTiles providers={data.isLoading ? null : data.providers} now={data.now} />
      {!hasRoom && <Rail data={data} />}
    </>
  );
}

export default function OverviewPage() {
  const data = useOverview();
  const hasRoom = useHasPanelRoom();
  const hasRail = hasRoom && !data.isUnused && (data.isLoading || data.isKnown);
  return (
    <PageFrame
      title={t("overview.page.title")}
      panel={
        hasRail
          ? {
              label: t("overview.needs.title"),
              content: (
                <VStack gap={roles.gap.section} padding={roles.page.padding}>
                  <Rail data={data} />
                </VStack>
              ),
            }
          : undefined
      }
    >
      {data.reads.map((read) => (
        <ReadError key={read.what} {...read} />
      ))}
      <Body data={data} hasRoom={hasRoom} />
    </PageFrame>
  );
}
