// Usage: the traffic of every source or of the chosen one, and the figures behind it by provider.
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Heading } from "@astryxdesign/core/Text";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useHashParams } from "../../app/useHashRoute.ts";
import { bucketsOf, Traffic } from "../../components/charts/index.ts";
import { icons } from "../../components/icons.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { Titled } from "../../components/Titled.tsx";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { sourceName } from "./sourceName.ts";
import { SourceTable } from "./SourceTable.tsx";
import { trafficOf } from "./summary.ts";
import { useSources } from "./useSources.ts";

// Selector holds no empty value, so "all providers" has a name of its own.
const ALL = "all";

export default function Usage() {
  const { rows, reads, isPartial } = useSources();
  const [params, setParams] = useHashParams();
  // `provider` names a row, or a provider whose first row it then is.
  const chosen =
    rows?.find((r) => r.key === params.provider) ??
    rows?.find((r) => r.provider === params.provider);
  const isEmpty = rows?.length === 0 && !isPartial;
  return (
    <PageFrame
      title={t("usage.page.title")}
      actions={
        <Selector
          label={t("usage.sources.source")}
          isLabelHidden
          value={chosen?.key ?? ALL}
          onChange={(value) =>
            setParams({ provider: value === ALL ? undefined : value }, "replace")
          }
          options={[
            { value: ALL, label: t("usage.sources.all") },
            ...(rows ?? []).map((s) => ({
              value: s.key,
              label: sourceName(s),
              icon: providerIcon(s.provider),
            })),
          ]}
        />
      }
    >
      {reads.map((read) => (
        <ReadError key={read.what} {...read} />
      ))}
      <Traffic rows={rows ? bucketsOf(trafficOf(rows, chosen?.key ?? "")) : null} />
      <VStack gap={3}>
        <Titled icon={icons.accounts}>
          <Heading level={3} accessibilityLevel={2}>
            {t("usage.sources.heading")}
          </Heading>
        </Titled>
        {isEmpty ? (
          <EmptyState
            icon={<Icon icon={icons.requests} size="lg" />}
            title={t("usage.sources.empty")}
            headingLevel={roles.heading.card}
            isCompact
          />
        ) : (
          <SourceTable rows={rows} chosen={chosen?.key ?? ""} />
        )}
      </VStack>
    </PageFrame>
  );
}
