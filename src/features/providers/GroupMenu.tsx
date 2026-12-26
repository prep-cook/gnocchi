// What can be done to one API key group, and its state as words.
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { StateLine } from "../../components/AccountState.tsx";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import type { GroupAction } from "../../app/useGroupWrites.ts";
import { RowAction, RowActions } from "../../components/RowActions.tsx";
import { icons } from "../../components/icons.ts";
import { stepState } from "../../components/stepState.ts";
import { StateText } from "../../components/Titled.tsx";
import { t } from "../../lib/i18n.ts";
import { showOf, waitsOf, type Entry, type KeyWait, type Show } from "../../lib/providerGroups.ts";
import { roughSpan } from "../../lib/time.ts";
import { keyStepOf } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";

const words: Record<Show, () => string> = {
  ready: () => t("providers.status.serving"),
  unknown: () => t("providers.status.unknown"),
  someFailing: () => t("providers.status.someFailing"),
  failing: () => t("providers.status.failing"),
  errors: () => t("providers.status.errors"),
  cooling: () => t("accounts.state.cooling"),
  noModels: () => t("providers.status.noModels"),
  noKeys: () => t("providers.status.noKeys"),
  disabled: () => t("providers.status.disabled"),
};

/** What a ready group says of the keys, or else of the models, that cool; null where none does. */
function coolingOf(waits: KeyWait[]) {
  const held = waits.filter((w) => w.until !== undefined).length;
  if (held) return { count: held, words: t("providers.status.keysCooling", { count: held }) };
  const count = new Set(waits.flatMap((w) => w.models.map((m) => m.model))).size;
  return count ? { count, words: t("accounts.state.readyCooling", { count }) } : null;
}

type StateProps = {
  entry: Entry;
  now: number;
  /** As an account's state: how much of what cools the line has room for. */
  cooling?: "whole" | "short" | "tooltip";
  isInRow?: boolean;
};

export function KeyState({ entry, now, cooling = "whole", isInRow = false }: StateProps) {
  const show = showOf(entry);
  const state = stepState[keyStepOf(show)];
  const waits = waitsOf(entry);
  // When the first key that waits whole is back; 0 without one, or once that time has passed.
  const soonest = Math.min(...waits.flatMap((w) => w.until ?? []));
  const until = soonest < Infinity && soonest > now ? soonest : 0;
  const backAt = until ? t("accounts.state.backAt", { at: until }) : "";
  if (show === "cooling") {
    const line = until
      ? t("accounts.state.backIn", { time: roughSpan(until - now) })
      : words.cooling();
    return <StateLine state={state} line={line} hint={backAt} isOneLine={isInRow} />;
  }
  const cooled = show === "ready" || show === "errors" ? coolingOf(waits) : null;
  if (!cooled) return <StateText state={state}>{words[show]()}</StateText>;
  const line = {
    whole: cooled.words,
    short: t("accounts.state.readyCoolingShort", { count: cooled.count }),
    tooltip: words.ready(),
  }[cooling];
  const hint = [cooling === "whole" ? "" : cooled.words, backAt].filter(Boolean).join(" · ");
  return <StateLine state={state} line={line} hint={hint} isOneLine={isInRow} />;
}

type GroupProps = {
  entry: Entry;
  isBusy: boolean;
  press: (action: GroupAction) => void;
  /** Asks, then ends the cooldowns of these keys; `isResetting` while that runs. */
  reset: (waits: KeyWait[]) => void;
  isResetting: boolean;
};

function actionsOf({ entry, isBusy, press, reset }: GroupProps) {
  const { family, group } = entry;
  const waits = waitsOf(entry);
  const act = (kind: GroupAction["kind"]) => ({
    isDisabled: isBusy,
    // A listed group has its id: `entryId` throws on one without.
    onClick: () => press({ kind, family, id: group["@id"] }),
  });
  return {
    edit: { label: t("providers.group.edit"), icon: icons.edit, ...act("edit") },
    /** Only where keys wait, and for those keys alone. */
    cooldown: waits.length
      ? {
          label: t("accounts.actions.resetCooldown"),
          icon: icons.resetCooldown,
          isDisabled: isBusy,
          onClick: () => reset(waits),
        }
      : null,
    remove: { label: t("providers.group.delete"), icon: icons.delete, ...act("delete") },
  };
}

/** The row has its own switch; the delete stands under the accounts' delete. */
export function GroupRowActions(props: GroupProps) {
  const { edit, cooldown, remove } = actionsOf(props);
  const { name } = props.entry;
  return (
    <RowActions
      places={[
        // As an account's: a group whose every key waits has the row's button instead.
        cooldown && showOf(props.entry) !== "cooling" && (
          <RowAction {...cooldown} name={name} isLoading={props.isResetting} />
        ),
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
  const { edit, cooldown, remove } = actionsOf(props);
  const items: DropdownMenuOption[] = [
    { label: t("accounts.actions.details"), icon: icons.info, onClick: showDetails },
    edit,
    ...(cooldown ? [cooldown] : []),
    { type: "divider" },
    remove,
  ];
  return (
    <ActionMenu
      label={t("providers.group.actions", { name: props.entry.name })}
      size={roles.rowAction.size}
      variant={roles.rowAction.variant}
      icon={
        props.isResetting ? (
          <Spinner size="sm" aria-label={t("accounts.actions.resetCooldown")} />
        ) : undefined
      }
      items={items}
    />
  );
}

/** The details' buttons to edit and, last, to delete; the switch goes between them. */
export function GroupButtons({ children, ...props }: GroupProps & { children?: ReactNode }) {
  const { edit, cooldown, remove } = actionsOf(props);
  const button = ({ icon, ...action }: typeof edit, isLoading?: boolean) => (
    <Button {...action} icon={<Icon icon={icon} size="sm" />} isLoading={isLoading} />
  );
  return (
    // The row centres the switch, which is shorter than the buttons beside it.
    <HStack gap={2} vAlign="center" wrap="wrap">
      {button(edit)}
      {children}
      {cooldown && button(cooldown, props.isResetting)}
      {button(remove)}
    </HStack>
  );
}
