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

/** The line of a cell, and in a phone's first column the line folded under it. */
function LineShape({ row, isFirst, lines }: { row: number; isFirst: boolean; lines: 1 | 2 }) {
  const { first, second, other } = layout.tableSkeleton;
  const width = isFirst ? first[row % first.length] : other;
  return (
    <VStack gap={1}>
      <LineSkeleton role="body" width={width} index={row} />
      {isFirst && lines === 2 && <LineSkeleton role="supporting" width={second} index={row} />}
    </VStack>
  );
}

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
  const shapes = columns.map(({ key, header, width, align }, i): TableColumn<ShapeRow> => ({
    key,
    header,
    width,
    align,
    renderCell: ({ id }) =>
      key === "actions" ? (
        <HStack hAlign={align === "end" ? "end" : "start"}>{buttonShape}</HStack>
      ) : (
        <LineShape row={Number(id)} isFirst={i === 0} lines={lines} />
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
