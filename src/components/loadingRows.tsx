import type { ReactNode } from "react";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Table, type TableColumn, type TableProps } from "@astryxdesign/core/Table";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";
import { Bone, LineSkeleton } from "./LineSkeleton.tsx";

/** Named once for a screen reader; the grey shapes inside say nothing. */
const Busy = ({ label, children }: { label: string; children: ReactNode }) => (
  <VStack gap={roles.gap.card} role="status" aria-busy aria-label={label}>
    {children}
  </VStack>
);

type ShapeRow = { id: string };
const shapeRows: ShapeRow[] = Array.from({ length: 6 }, (_, i) => ({ id: String(i) }));

const buttonShape = <Bone width={layout.rowControl} height={layout.rowControl} radius={2} />;

const { first, second, other } = layout.tableSkeleton;

// The lines of each row, made once: those of a first column, and those of any other.
const firstLines = shapeRows.map((_, row) => (
  <LineSkeleton role="body" width={first[row % first.length]} index={row} />
));
const otherLines = shapeRows.map((_, row) => (
  <LineSkeleton role="body" width={other} index={row} />
));
/** A first column's where a phone folds a line under it. */
const foldedLines = shapeRows.map((_, row) => (
  <VStack gap={1}>
    {firstLines[row]}
    <LineSkeleton role="supporting" width={second} index={row} />
  </VStack>
));

/**
 * A table on its way: the loaded table's own columns over grey lines, with a button in the column
 * `actions`. `lines`: those of the first column, two where a phone folds the rest under it.
 */
export function LoadingTable<T extends Record<string, unknown>>({
  label,
  columns,
  lines = 1,
  density = roles.table.density,
}: {
  label: string;
  columns: TableColumn<T>[];
  lines?: 1 | 2;
  density?: TableProps<ShapeRow>["density"];
}) {
  const leading = lines === 2 ? foldedLines : firstLines;
  const shapes = columns.map(({ key, header, width, align }, i): TableColumn<ShapeRow> => ({
    key,
    header,
    width,
    align,
    renderCell: ({ id }) =>
      key === "actions" ? (
        <HStack hAlign={align === "end" ? "end" : "start"}>{buttonShape}</HStack>
      ) : (
        (i === 0 ? leading : otherLines)[Number(id)]
      ),
  }));
  return (
    <Busy label={label}>
      <Table<ShapeRow>
        data={shapeRows}
        columns={shapes}
        idKey="id"
        density={density}
        dividers="rows"
      />
    </Busy>
  );
}
