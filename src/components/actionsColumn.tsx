// The end of a row, in one order on every page: its switch, then its actions.
import type { ReactNode } from "react";
import { HStack } from "@astryxdesign/core/Layout";
import { pixel, type TableColumn } from "@astryxdesign/core/Table";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";

/** What turns a row on and off, right before its actions. */
export const switchColumn = <T extends Record<string, unknown>>(
  renderCell: (row: T) => ReactNode,
  /** A phone's cells have a smaller inset. */
  isPhone: boolean,
): TableColumn<T> => ({
  key: "switch",
  header: <VisuallyHidden>{t("accounts.actions.enable")}</VisuallyHidden>,
  width: pixel(isPhone ? layout.columns.switchNarrow : layout.columns.switch),
  renderCell,
});

/** A table's last column: the row's actions, which end on the line of the header's end. */
export const actionsColumn = <T extends Record<string, unknown>>(
  renderCell: (row: T) => ReactNode,
  /** Wider than one button where the row's actions stand in the open. */
  width: number = layout.columns.menu,
): TableColumn<T> => ({
  key: "actions",
  header: <VisuallyHidden>{t("app.row.actions")}</VisuallyHidden>,
  width: pixel(width),
  align: "end",
  renderCell: (row) => <HStack hAlign="end">{renderCell(row)}</HStack>,
});
