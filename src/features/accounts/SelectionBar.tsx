// Over the end of the list while accounts are selected. Every action acts on whole files.
import type { Dispatch, SetStateAction } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Spinner } from "@astryxdesign/core/Spinner";
import { TableSelectionToolbar } from "@astryxdesign/core/Table";
import { icons } from "../../components/icons.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import type { Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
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
  /** The accounts listed; the bar says how many selected ones are not. */
  shown: Row[];
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  writes: Writes;
  /** After the selection was cleared by its button. */
  onClear: () => void;
};

/** What can be done with the selection: switching off has a button of its own, the rest a menu. */
function useActions({ rows, shown, selected, setSelected, writes }: Props) {
  const isAvailable = useAvailable();
  const files = reach(rows, selected);
  const canSwitch = (disabled: boolean) =>
    isAvailable(routes.batchCredentials) && toSwitch(files, selected, disabled).length > 0;
  // From the selection as it is when the files go, not as it was when the batch began.
  const drop = (keys: string[]) =>
    setSelected((now) => new Set([...now].filter((k) => !keys.includes(k))));
  const items = [
    {
      label: t("accounts.actions.enable"),
      icon: icons.enable,
      busy: "enable",
      isDisabled: !canSwitch(false),
      onClick: () => writes.setStatus(rows, selected, false),
    },
    {
      label: t("accounts.actions.refresh"),
      icon: icons.refresh,
      busy: "refresh",
      isDisabled: !isAvailable(routes.refreshCredential),
      onClick: () => void writes.refresh(files, selected),
    },
    {
      label: t("accounts.actions.delete"),
      icon: icons.delete,
      busy: "delete",
      isDisabled:
        !isAvailable(routes.batchCredentials) || files.every((g) => g[0].account.runtime_only),
      onClick: () => writes.remove(files, selected, shown, drop),
    },
  ];
  return { items, canDisable: canSwitch(true) };
}

export function SelectionBar(props: Props) {
  const { rows, shown, selected, setSelected, writes, onClear } = props;
  const { items, canDisable } = useActions(props);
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
          t("accounts.batch.selected", { count, hidden: notShown(selected, shown) })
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
              onClick={() => writes.setStatus(rows, selected, true)}
            />
            <MoreMenu
              label={t("accounts.batch.more")}
              icon={running ? <Spinner size="sm" aria-label={running.label} /> : undefined}
              items={items.map(({ label, icon, isDisabled, onClick }) => ({
                label,
                icon,
                isDisabled,
                onClick,
              }))}
            />
          </>
        }
      />
    </Card>
  );
}
