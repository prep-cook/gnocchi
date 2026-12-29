// Over the end of the list while accounts or key groups are selected. Every action on accounts acts
// on whole files.
import type { Dispatch, SetStateAction } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { Spinner } from "@astryxdesign/core/Spinner";
import { TableSelectionToolbar } from "@astryxdesign/core/Table";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { icons } from "../../components/icons.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import type { Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import { entryId, type Entry } from "../../lib/providerGroups.ts";
import { countText } from "./batch.ts";
import { keysToSwitch, type Shown } from "./keys.ts";
import { notShown, reach, toSwitch } from "./rows.ts";
import type { Writes } from "./writes.tsx";

const styles = stylex.create({
  // It floats over the end of the cards, as wide as they are; a Card without padding keeps the
  // toolbar from reaching into the page's inset.
  floating: {
    position: "sticky",
    insetBlockEnd: "var(--spacing-4)",
    zIndex: 1,
    // Rows scroll under it, and the bar's own surface is a see-through wash.
    backgroundColor: "var(--color-background-popover)",
    borderRadius: "var(--radius-element)",
    boxShadow: "var(--shadow-med)",
  },
});

type Props = {
  /** Every account, the selected ones naming the documents they were selected with. */
  rows: Row[];
  /** Every key group. */
  entries: Entry[];
  /** What showed each selected key group when it was selected. */
  pickedKeys: Shown;
  /** The ids of the rows drawn now; the bar says how many selected ones are not. */
  shown: string[];
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  writes: Writes;
  /** A key group's own switch, edit or delete is under way: no second config write beside it. */
  isBlocked: boolean;
  /** After a delete: unticks the deleted rows and closes the details of one of them. */
  onDeleted: (keys: string[]) => void;
  /** After the selection was cleared by its button. */
  onClear: () => void;
  /** A phone, or cards as narrow as one: switching off has a button, the rest a menu. */
  isNarrow: boolean;
};

/** What can be done with the selection beside switching it off, delete last. */
function useActions(props: Props, groups: Entry[]) {
  const { rows, shown, selected, pickedKeys, writes, isBlocked, onDeleted } = props;
  const picked = { groups, shown: pickedKeys };
  const isAvailable = useAvailable();
  const files = reach(rows, selected);
  const canSwitch = (disabled: boolean) =>
    (isAvailable(routes.batchCredentials) && toSwitch(files, selected, disabled).length > 0) ||
    keysToSwitch(groups, disabled).length > 0;
  const hasDeletable =
    isAvailable(routes.batchCredentials) && files.some((g) => !g[0].account.runtime_only);
  const items = [
    {
      label: t("accounts.actions.enable"),
      icon: icons.enable,
      busy: "enable",
      isDisabled: !canSwitch(false),
      onClick: () => writes.setStatus(rows, selected, false, picked),
    },
    {
      label: t("accounts.actions.refresh"),
      tooltip: t("accounts.actions.refreshHint"),
      icon: icons.refresh,
      busy: "refresh",
      isDisabled: !isAvailable(routes.refreshCredential) || !files.length,
      onClick: () => void writes.refresh(files, selected),
    },
    {
      label: t("accounts.actions.delete"),
      icon: icons.delete,
      busy: "delete",
      isDisabled: !hasDeletable && !groups.length,
      onClick: () => writes.remove(files, selected, shown, onDeleted, picked),
    },
  ];
  const busy = writes.busy || isBlocked;
  return {
    items: items.map((i) => ({ ...i, isDisabled: busy || i.isDisabled })),
    canDisable: !busy && canSwitch(true),
  };
}

export function SelectionBar(props: Props) {
  const { rows, entries, shown, selected, setSelected, writes, onClear, isNarrow } = props;
  const { pickedKeys } = props;
  const groups = entries.filter((e) => selected.has(entryId(e)));
  const { items, canDisable } = useActions(props, groups);
  const running = items.find((i) => writes.isBusy(i.busy, selected));
  return (
    <Card padding={0} variant="transparent" xstyle={styles.floating}>
      <TableSelectionToolbar
        label={t("accounts.batch.label")}
        selection={{
          selectedKeys: selected,
          selectedCount: selected.size,
          hasSelection: selected.size > 0,
          clearSelection: () => {
            setSelected(new Set());
            onClear();
          },
        }}
        renderSelectionLabel={(count) =>
          t("accounts.batch.selected", {
            what: countText(count - groups.length, groups.length),
            hidden: notShown(selected, shown),
          })
        }
        clearLabel={t("accounts.batch.clear")}
        startContent={
          <>
            <Button
              label={t("accounts.actions.disable")}
              variant="ghost"
              icon={<Icon icon={icons.enable} size="sm" />}
              isLoading={writes.isBusy("disable", selected)}
              isDisabled={!canDisable}
              onClick={() => writes.setStatus(rows, selected, true, { groups, shown: pickedKeys })}
            />
            {isNarrow ? (
              <ActionMenu
                alignment="start"
                label={t("accounts.batch.more")}
                icon={running ? <Spinner size="sm" aria-label={running.label} /> : undefined}
                items={items.map(({ label, icon, isDisabled, onClick }) => ({
                  label,
                  icon,
                  isDisabled,
                  onClick,
                }))}
              />
            ) : (
              items.map(({ label, tooltip, icon, busy, isDisabled, onClick }) => (
                <Button
                  key={busy}
                  label={label}
                  tooltip={tooltip}
                  variant="ghost"
                  icon={<Icon icon={icon} size="sm" />}
                  isLoading={writes.isBusy(busy, selected)}
                  isDisabled={isDisabled}
                  onClick={onClick}
                />
              ))
            )}
          </>
        }
      />
    </Card>
  );
}
