import { Table, useTableGroupedRows, type TableColumn } from "@astryxdesign/core/Table";
import { roles } from "../../themes/site/roles.ts";

/** Rows under foldable headings, one heading a group, each with its count. */
export function Grouped<T extends Record<string, unknown> & { key: string; group: string }>({
  rows,
  columns,
  folded,
  onFold,
}: {
  /** In the order of their groups. */
  rows: T[];
  columns: TableColumn<T>[];
  folded: Set<string>;
  onFold: (group: string) => void;
}) {
  const grouped = useTableGroupedRows<T>({
    data: rows,
    groupBy: (row) => row.group,
    collapsedGroups: folded,
    onToggleGroup: onFold,
    getRowKey: (row) => row.key,
  });
  return (
    <Table<T>
      data={grouped.data}
      columns={columns}
      idKey={grouped.idKey}
      density={roles.table.density}
      dividers="rows"
      textOverflow="truncate"
      hasHover
      plugins={{ grouped: grouped.plugin }}
    />
  );
}
