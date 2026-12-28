// The prices in a model's details: one block a source, each with its four amounts.
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Text } from "@astryxdesign/core/Text";
import { icons } from "../../components/icons.ts";
import { BoneLine } from "../../components/LineSkeleton.tsx";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { t } from "../../lib/i18n.ts";
import { dollars } from "../../lib/ownPrices.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import type { ModelRow, SourcePrice } from "./modelConfig.ts";
import { markOf } from "./prices.ts";

function Source({ source, isNamed }: { source: SourcePrice; isNamed: boolean }) {
  const { price, group } = source;
  const mark = price ? markOf(source) : t("usage.cost.noPrice");
  const amounts = price && [
    [t("usage.cost.input"), price.input],
    [t("usage.cost.output"), price.output],
    [t("models.price.cacheRead"), price.cache_read],
    [t("models.price.cacheWrite"), price.cache_write],
  ];
  return (
    <VStack gap={1}>
      <Text weight={roles.textWeight.emphasis} wordBreak="break-word">
        {[group ?? t("models.price.accounts"), isNamed && source.model, mark]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {amounts && (
        <MetadataList columns="single" label={{ position: "start", width: layout.detailLabel }}>
          {amounts.map(([name, amount]) => (
            <MetadataListItem key={name} label={name ?? ""}>
              <Text hasTabularNumbers>{amount ? dollars(amount) : "—"}</Text>
            </MetadataListItem>
          ))}
        </MetadataList>
      )}
    </VStack>
  );
}

export function ModelPrices({ row, onPrice }: { row: ModelRow; onPrice: () => void }) {
  const { prices, upstreams } = row;
  return (
    <PanelBlock title={t("models.col.price")}>
      <VStack gap={3}>
        {!prices && (
          <Text>
            <BoneLine />
          </Text>
        )}
        {!!prices?.length && (
          <Text type={roles.textType.supporting} color="secondary">
            {t("models.price.unit")}
          </Text>
        )}
        {prices?.map((source) => (
          <Source
            key={`${source.key_group ?? ""}/${source.model}`}
            source={source}
            isNamed={!!upstreams}
          />
        ))}
        <HStack>
          <Button
            label={t("models.row.setPrice")}
            icon={<Icon icon={icons.cost} size="sm" />}
            onClick={onPrice}
          />
        </HStack>
      </VStack>
    </PanelBlock>
  );
}
