// What can be done to one API key group, and its state as words.
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import type { GroupAction } from "../../app/useGroupWrites.ts";
import { icons } from "../../components/icons.ts";
import { stepState } from "../../components/stepState.ts";
import { StateText } from "../../components/Titled.tsx";
import { t } from "../../lib/i18n.ts";
import { showOf, type Entry, type Show } from "../../lib/providerGroups.ts";
import { keyStepOf } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";

const words: Record<Show, () => string> = {
  ready: () => t("providers.status.serving"),
  unknown: () => t("providers.status.unknown"),
  someFailing: () => t("providers.status.someFailing"),
  failing: () => t("providers.status.failing"),
  errors: () => t("providers.status.errors"),
  noModels: () => t("providers.status.noModels"),
  noKeys: () => t("providers.status.noKeys"),
  disabled: () => t("providers.status.disabled"),
};

export function KeyState({ entry }: { entry: Entry }) {
  const show = showOf(entry);
  return <StateText state={stepState[keyStepOf(show)]}>{words[show]()}</StateText>;
}

/** The row has its own switch, and the details their own button to edit. */
export function GroupMenu({
  entry: { family, group, name },
  isBusy,
  press,
  showDetails,
}: {
  entry: Entry;
  isBusy: boolean;
  press: (action: GroupAction) => void;
  /** Absent in the details, whose menu holds only the delete. */
  showDetails?: () => void;
}) {
  const act = (kind: GroupAction["kind"]) => ({
    isDisabled: isBusy,
    // A listed group has its id: `entryId` throws on one without.
    onClick: () => press({ kind, family, id: group["@id"] }),
  });
  const remove = { label: t("providers.group.delete"), icon: icons.delete, ...act("delete") };
  const items: DropdownMenuOption[] = showDetails
    ? [
        { label: t("accounts.actions.details"), icon: icons.info, onClick: showDetails },
        { label: t("providers.group.edit"), icon: icons.edit, ...act("edit") },
        { type: "divider" },
        remove,
      ]
    : [remove];
  return (
    <MoreMenu
      label={t("providers.group.actions", { name })}
      size={showDetails ? roles.rowAction.size : "md"}
      variant={showDetails ? roles.rowAction.variant : "secondary"}
      alignment="end"
      items={items}
    />
  );
}
