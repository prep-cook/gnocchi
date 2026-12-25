import type { ReactNode } from "react";
import { HStack } from "@astryxdesign/core/Layout";
import { pixel, type TableColumn } from "@astryxdesign/core/Table";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { layout } from "../themes/site/layout.ts";

/** A table's last column: the row's menu or its one button, which ends on the page's right line. */
export const actionsColumn = <T extends Record<string, unknown>>(
  label: string,
  renderCell: (row: T) => ReactNode,
): TableColumn<T> => ({
  key: "actions",
  header: <VisuallyHidden>{label}</VisuallyHidden>,
  width: pixel(layout.columns.menu),
  align: "end",
  renderCell: (row) => <HStack hAlign="end">{renderCell(row)}</HStack>,
});
