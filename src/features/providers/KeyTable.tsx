// One provider's API key groups, a row each; the menu edits a group.
import { VStack } from "@astryxdesign/core/Layout";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import type { GroupAction } from "../../app/useGroupWrites.ts";
import { icons } from "../../components/icons.ts";
import { stepState } from "../../components/stepState.ts";
import { StateText } from "../../components/Titled.tsx";
import { sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { showOf, type Entry, type Show } from "../../lib/providerGroups.ts";
import { keyStepOf } from "../../lib/triage.ts";
import { layout } from "../../themes/site/layout.ts";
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

function GroupMenu({
  entry: { family, group, name },
  isBusy,
  press,
}: {
  entry: Entry;
  isBusy: boolean;
  press: (action: GroupAction) => void;
}) {
  const id = group["@id"];
  const act = (kind: GroupAction["kind"]) => ({
    isDisabled: isBusy || !id,
    onClick: () => id && press({ kind, family, id }),
  });
  return (
    <MoreMenu
      label={t("providers.group.actions", { name })}
      size={roles.rowAction.size}
      variant={roles.rowAction.variant}
      alignment="end"
      items={[
        { label: t("providers.group.edit"), icon: icons.edit, ...act("edit") },
        // The server switches off no other family's groups.
        ...(family === "openai-compatibility"
          ? [
              {
                label: group.disabled ? t("providers.group.enable") : t("providers.group.disable"),
                icon: icons.enable,
                ...act("toggle"),
              },
            ]
          : []),
        { type: "divider" },
        { label: t("providers.group.delete"), icon: icons.delete, ...act("delete") },
      ]}
    />
  );
}

export function columnsOf({
  isNarrow,
  ...menu
}: {
  isNarrow: boolean;
  isBusy: boolean;
  press: (action: GroupAction) => void;
}): TableColumn<Entry>[] {
  const name = (entry: Entry) => <Text maxLines={1}>{entry.name}</Text>;
  const state = (entry: Entry) => {
    const show = showOf(entry);
    return <StateText state={stepState[keyStepOf(show)]}>{words[show]()}</StateText>;
  };
  const keys: TableColumn<Entry> = {
    key: "keys",
    header: t("providers.table.keys"),
    width: pixel(isNarrow ? layout.columns.countNarrow : layout.columns.count),
    align: "end",
    renderCell: (entry) => <Text hasTabularNumbers>{entry.keys.length}</Text>,
  };
  const actions: TableColumn<Entry> = {
    key: "actions",
    header: <VisuallyHidden>{t("providers.table.actions")}</VisuallyHidden>,
    width: pixel(layout.columns.menu),
    renderCell: (entry) => <GroupMenu entry={entry} {...menu} />,
  };
  if (isNarrow)
    return [
      {
        key: "name",
        header: t("providers.table.group"),
        width: proportional(1),
        renderCell: (entry) => (
          <VStack gap={1}>
            {name(entry)}
            {state(entry)}
          </VStack>
        ),
      },
      keys,
      actions,
    ];
  return [
    { key: "name", header: t("providers.table.group"), width: proportional(1), renderCell: name },
    {
      key: "endpoint",
      header: t("providers.table.endpoint"),
      width: proportional(2),
      renderCell: ({ group }) => (
        <Text maxLines={1}>{group["base-url"] || t("providers.group.defaultEndpoint")}</Text>
      ),
    },
    { key: "state", header: t("providers.table.state"), width: proportional(1), renderCell: state },
    keys,
    {
      key: "requests",
      header: t("providers.table.requests"),
      width: pixel(layout.columns.count),
      align: "end",
      renderCell: ({ traffic }) => (
        <Text hasTabularNumbers>
          {traffic
            ? t("accounts.table.count", { count: sum(traffic.total) })
            : t("accounts.table.none")}
        </Text>
      ),
    },
    actions,
  ];
}
