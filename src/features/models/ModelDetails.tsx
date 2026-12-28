import { Button } from "@astryxdesign/core/Button";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { StateText } from "../../components/Titled.tsx";
import { label } from "../../lib/credentials.ts";
import { accountsHref } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import {
  hasAccountRules,
  isChannel,
  modelStepOf,
  stateOf,
  type Down,
  type ModelRow,
} from "./modelConfig.ts";
import { ModelPrices } from "./ModelPrices.tsx";
import { detailReasonOf } from "./words.ts";

const nextSteps: Record<Required<Down>["to"], { label: () => string; icon: IconProps["icon"] }> = {
  why: { label: () => t("models.details.why"), icon: icons.info },
  connect: { label: () => t("models.details.connect"), icon: icons.signIn },
  addKey: { label: () => t("models.details.addKey"), icon: icons.keys },
};

/** A token limit; 0 is a limit the catalog does not state. */
const limit = (n: number) => (n > 0 ? t("models.panel.tokens", { n }) : t("models.panel.noLimit"));

function Aliases({ aliases }: { aliases: readonly string[] }) {
  return (
    <PanelBlock title={t("models.col.aliases")}>
      {aliases.length ? (
        <VStack gap={1}>
          {aliases.map((alias) => (
            <Text key={alias} type={roles.textType.identifier} wordBreak="break-word">
              {alias}
            </Text>
          ))}
        </VStack>
      ) : (
        <Text color="secondary">{t("models.row.noAlias")}</Text>
      )}
    </PanelBlock>
  );
}

export function ModelDetails({
  row,
  onPrice,
  onAlias,
  onClose,
}: {
  row: ModelRow;
  onPrice: () => void;
  onAlias: () => void;
  onClose: () => void;
}) {
  const { copy, isCopied } = useClipboard({ announce: t("models.row.copied") });
  // One excluded everywhere needs nobody, so it has no next step.
  const next = modelStepOf(row) === "excluded" ? undefined : row.down;
  const { channel, groupName } = row;
  const upstream = row.upstreams?.join(", ") ?? row.upstream;
  return (
    <Details
      title={row.id}
      state={<StateText state={stateOf(row)}>{detailReasonOf(row)}</StateText>}
      actions={
        <>
          <Button
            label={t("models.row.copyId")}
            icon={<Icon icon={isCopied ? "check" : "copy"} size="sm" />}
            onClick={() => void copy(row.id)}
          />
          {isChannel(channel) && hasAccountRules(channel) && (
            <Button
              label={t("models.row.addAlias")}
              icon={<Icon icon={icons.add} size="sm" />}
              onClick={onAlias}
            />
          )}
          {next?.to && (
            <Button
              label={nextSteps[next.to].label()}
              icon={<Icon icon={nextSteps[next.to].icon} size="sm" />}
              href={next.href}
            />
          )}
        </>
      }
      facts={[
        [
          t("models.col.family"),
          <Link key="family" href={accountsHref({ provider: channel })}>
            {groupName ?? label(channel)}
          </Link>,
        ],
        ...(upstream ? [[t("models.panel.upstream"), upstream] as const] : []),
        [t("models.panel.context"), limit(row.context)],
        [t("models.panel.output"), limit(row.output)],
      ]}
      record={
        <>
          <ModelPrices row={row} onPrice={onPrice} />
          {(!row.upstream || row.aliases.length > 0) && <Aliases aliases={row.aliases} />}
        </>
      }
      onClose={onClose}
    />
  );
}
