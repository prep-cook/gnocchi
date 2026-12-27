import { useTableGroupedRows, type TableColumn } from "@astryxdesign/core/Table";
import { DataTable, type TableState } from "../../components/DataTable.tsx";

/** Rows under foldable headings, one heading a group, each with its count. */
export function GroupedTable<T extends Record<string, unknown> & { key: string; group: string }>({
  rows,
  folded,
  onFold,
  ...table
}: TableState<T> & {
  /** `rows` come in the order of their groups. */
  columns: TableColumn<T>[];
  folded: Set<string>;
  onFold: (group: string) => void;
}) {
  const grouped = useTableGroupedRows<T>({
    data: rows ?? [],
    groupBy: (row) => row.group,
    collapsedGroups: folded,
    onToggleGroup: onFold,
    getRowKey: (row) => row.key,
  });
  return (
    <DataTable<T>
      rows={rows && grouped.data}
      idKey={grouped.idKey}
      plugins={{ grouped: grouped.plugin }}
      {...table}
    />
  );
}
