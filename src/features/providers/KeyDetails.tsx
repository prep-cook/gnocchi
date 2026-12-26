// The open API key group: its state, what can be done, and what it holds.
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import type { GroupAction } from "../../app/useGroupWrites.ts";
import { Details } from "../../components/Details.tsx";
import { PanelBlock } from "../../components/PanelBlock.tsx";
import { recentMinutes, sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { logsHref } from "../../lib/logsHref.ts";
import { entryId, type Entry, type KeyWait } from "../../lib/providerGroups.ts";
import { roles } from "../../themes/site/roles.ts";
import { GroupButtons, KeyState } from "./GroupMenu.tsx";
import { KeyDetailsKeys } from "./KeyDetailsKeys.tsx";

type KeysProps = {
  entry: Entry;
  now: number;
  isBusy: boolean;
  isResetting: boolean;
  reset: (waits: KeyWait[]) => void;
};

/** What the group holds: its keys and its models. */
function Holds(props: KeysProps) {
  const { entry } = props;
  const models = (entry.group.models ?? []).map((m) => m.alias || m.name).filter(Boolean);
  return (
    <VStack gap={roles.gap.card}>
      <PanelBlock title={t("providers.table.keys")}>
        <KeyDetailsKeys {...props} />
      </PanelBlock>
      <PanelBlock title={t("providers.panel.models")}>
        {models.length ? (
          <VStack gap={1}>
            {models.map((model, i) => (
              <Text key={i} type={roles.textType.identifier} wordBreak="break-word">
                {model}
              </Text>
            ))}
          </VStack>
        ) : (
          <Text color="secondary">{t("accounts.table.none")}</Text>
        )}
      </PanelBlock>
    </VStack>
  );
}

export function KeyDetails({
  isToggling,
  press,
  onClose,
  ...keys
}: KeysProps & {
  isToggling: boolean;
  press: (action: GroupAction) => void;
  onClose: () => void;
}) {
  const { entry, now, isBusy, reset, isResetting } = keys;
  const { family, group, name, traffic } = entry;
  const id = group["@id"];
  const minutes = recentMinutes([traffic]);
  return (
    <Details
      title={name}
      state={<KeyState entry={entry} now={now} />}
      actions={
        <GroupButtons
          entry={entry}
          isBusy={isBusy || !id}
          press={press}
          reset={reset}
          isResetting={isResetting}
        >
          <Switch
            label={t("accounts.actions.enable")}
            value={!group.disabled}
            isLoading={isToggling}
            isDisabled={isBusy || !id}
            onChange={() => id && press({ kind: "toggle", family, id })}
          />
        </GroupButtons>
      }
      facts={[
        [t("providers.table.endpoint"), group["base-url"] || t("providers.group.defaultEndpoint")],
        [
          minutes ? t("accounts.panel.recent", { minutes }) : t("accounts.columns.requests"),
          <VStack gap={1} hAlign="start">
            {traffic
              ? t("accounts.panel.requests", {
                  total: sum(traffic.total),
                  failed: sum(traffic.failed),
                })
              : t("app.quota.notReported")}
            <Link href={logsHref({ filter: entryId(entry) })}>
              {t("providers.panel.viewRequests")}
            </Link>
          </VStack>,
        ],
      ]}
      record={<Holds {...keys} />}
      onClose={onClose}
    />
  );
}
