import type { ReactNode } from "react";
import { HStack } from "@astryxdesign/core/Layout";
import { pixel, type TableColumn } from "@astryxdesign/core/Table";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { layout } from "../themes/site/layout.ts";

/** A table's last column: the row's actions, which end on the page's right line. */
export const actionsColumn = <T extends Record<string, unknown>>(
  label: string,
  renderCell: (row: T) => ReactNode,
  /** Wider than one button where the row's actions stand in the open. */
  width: number = layout.columns.menu,
): TableColumn<T> => ({
  key: "actions",
  header: <VisuallyHidden>{label}</VisuallyHidden>,
  width: pixel(width),
  align: "end",
  renderCell: (row) => <HStack hAlign="end">{renderCell(row)}</HStack>,
});
