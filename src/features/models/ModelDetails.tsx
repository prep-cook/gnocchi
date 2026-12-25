import { Button } from "@astryxdesign/core/Button";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { StateText } from "../../components/Titled.tsx";
import { label } from "../../lib/credentials.ts";
import { accountsHref } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import { isChannel, modelStepOf, stateOf, type Down, type ModelRow } from "./modelConfig.ts";
import { providerHref } from "./serving.ts";
import { detailReasonOf } from "./words.ts";

const nextSteps: Record<Down["to"], () => string> = {
  why: () => t("models.details.why"),
  connect: () => t("models.details.connect"),
  addKey: () => t("models.details.addKey"),
};

/** A token limit; 0 is a limit the catalog does not state. */
const limit = (n: number) => (n > 0 ? t("models.panel.tokens", { n }) : t("models.panel.noLimit"));

export function ModelDetails({
  row,
  onAlias,
  onClose,
}: {
  row: ModelRow;
  onAlias: () => void;
  onClose: () => void;
}) {
  const { copy, isCopied } = useClipboard({ announce: t("models.row.copied") });
  // One excluded everywhere needs nobody, so it has no next step.
  const next = modelStepOf(row) === "excluded" ? undefined : row.down;
  const { channel, groupName } = row;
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
          {!groupName && (
            <Button
              label={t("models.row.addAlias")}
              icon={<Icon icon={icons.add} size="sm" />}
              onClick={onAlias}
            />
          )}
          {next && <Button label={nextSteps[next.to]()} href={next.href} />}
        </>
      }
      facts={[
        [
          t("models.col.family"),
          <Link
            key="family"
            href={isChannel(channel) ? providerHref(channel) : accountsHref({ provider: channel })}
          >
            {groupName ?? label(channel)}
          </Link>,
        ],
        ...(row.upstream ? [[t("models.panel.upstream"), row.upstream] as const] : []),
        ...(!row.upstream || row.aliases.length
          ? [[t("models.col.aliases"), row.aliases.join(", ") || t("models.row.noAlias")] as const]
          : []),
        [t("models.panel.context"), limit(row.context)],
        [t("models.panel.output"), limit(row.output)],
      ]}
      onClose={onClose}
    />
  );
}
