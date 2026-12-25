// The open API key group: its state, what can be done, and what it holds.
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Switch } from "@astryxdesign/core/Switch";
import type { GroupAction } from "../../app/useGroupWrites.ts";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import type { Entry } from "../../lib/providerGroups.ts";
import { GroupMenu, KeyState } from "./GroupMenu.tsx";

export function KeyDetails({
  entry,
  isBusy,
  isToggling,
  press,
  onClose,
}: {
  entry: Entry;
  isBusy: boolean;
  isToggling: boolean;
  press: (action: GroupAction) => void;
  onClose: () => void;
}) {
  const { family, group, name, keys, traffic } = entry;
  const id = group["@id"];
  const models = (group.models ?? []).map((m) => m.alias || m.name).filter(Boolean);
  return (
    <Details
      title={name}
      state={<KeyState entry={entry} />}
      actions={
        <>
          <Button
            label={t("providers.group.edit")}
            icon={<Icon icon={icons.edit} size="sm" />}
            isDisabled={isBusy || !id}
            onClick={() => id && press({ kind: "edit", family, id })}
          />
          <GroupMenu entry={entry} isBusy={isBusy} press={press} />
          {/* The server switches off no other family's groups. */}
          {family === "openai-compatibility" && (
            <Switch
              label={t("accounts.actions.enable")}
              value={!group.disabled}
              isLoading={isToggling}
              isDisabled={isBusy || !id}
              onChange={() => id && press({ kind: "toggle", family, id })}
            />
          )}
        </>
      }
      facts={[
        [t("providers.table.endpoint"), group["base-url"] || t("providers.group.defaultEndpoint")],
        [t("providers.table.keys"), String(keys.length)],
        [t("providers.panel.models"), models.join(", ") || t("accounts.table.none")],
        [
          t("accounts.panel.recent"),
          traffic
            ? t("accounts.panel.requests", {
                total: sum(traffic.total),
                failed: sum(traffic.failed),
              })
            : t("app.quota.notReported"),
        ],
      ]}
      onClose={onClose}
    />
  );
}
