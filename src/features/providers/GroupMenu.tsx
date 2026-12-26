// What can be done to one API key group, and its state as words.
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import type { GroupAction } from "../../app/useGroupWrites.ts";
import { RowAction, RowActions } from "../../components/RowActions.tsx";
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

type GroupProps = {
  entry: Entry;
  isBusy: boolean;
  press: (action: GroupAction) => void;
};

function actionsOf({ entry: { family, group }, isBusy, press }: GroupProps) {
  const act = (kind: GroupAction["kind"]) => ({
    isDisabled: isBusy,
    // A listed group has its id: `entryId` throws on one without.
    onClick: () => press({ kind, family, id: group["@id"] }),
  });
  return {
    edit: { label: t("providers.group.edit"), icon: icons.edit, ...act("edit") },
    remove: { label: t("providers.group.delete"), icon: icons.delete, ...act("delete") },
  };
}

/** The row has its own switch; the delete stands under the accounts' delete. */
export function GroupRowActions(props: GroupProps) {
  const { edit, remove } = actionsOf(props);
  const { name } = props.entry;
  return (
    <RowActions
      places={[
        null,
        null,
        null,
        <RowAction {...edit} name={name} />,
        <RowAction {...remove} name={name} />,
      ]}
    />
  );
}

/** The row's menu, where the card has no room for its actions. */
export function GroupMenu({ showDetails, ...props }: GroupProps & { showDetails: () => void }) {
  const { edit, remove } = actionsOf(props);
  const items: DropdownMenuOption[] = [
    { label: t("accounts.actions.details"), icon: icons.info, onClick: showDetails },
    edit,
    { type: "divider" },
    remove,
  ];
  return (
    <ActionMenu
      label={t("providers.group.actions", { name: props.entry.name })}
      size={roles.rowAction.size}
      variant={roles.rowAction.variant}
      items={items}
    />
  );
}

/** The details' buttons to edit and, last, to delete; the switch goes between them. */
export function GroupButtons({ children, ...props }: GroupProps & { children?: ReactNode }) {
  const { edit, remove } = actionsOf(props);
  const button = ({ icon, ...action }: typeof edit) => (
    <Button {...action} icon={<Icon icon={icon} size="sm" />} />
  );
  return (
    // The row centres the switch, which is shorter than the buttons beside it.
    <HStack gap={2} vAlign="center" wrap="wrap">
      {button(edit)}
      {children}
      {button(remove)}
    </HStack>
  );
}
