// The table of every page: its frame, density, dividers, hover, loading rows and empty state. A page
// gives the columns and the rows; actionsColumn.tsx has the columns at the end of a row.
import type { ComponentProps, ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Card } from "@astryxdesign/core/Card";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import {
  Table,
  type TableColumn,
  type TablePlugin,
  type TableProps,
} from "@astryxdesign/core/Table";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";
import { Bone, LineSkeleton } from "./LineSkeleton.tsx";

type Row = Record<string, unknown>;

/** The card a table stands in on a computer; a phone's rows run to the edges without a frame. */
export const TableFrame = ({
  isPhone,
  ...props
}: { isPhone: boolean } & Pick<
  ComponentProps<typeof Card>,
  "ref" | "role" | "aria-label" | "xstyle" | "children"
>) => <Card padding={0} variant={isPhone ? "transparent" : "default"} {...props} />;

const styles = stylex.create({
  headStart: { paddingInlineStart: "var(--spacing-4)" },
  headEnd: { paddingInlineEnd: "var(--spacing-4)" },
  row: (height: string) => ({ height }),
});

/**
 * What the library leaves to a computer's rows: it insets the header's outer cells less than those
 * under them, and a row of text alone is lower than one with buttons.
 */
const roomy: TablePlugin<Row> = {
  transformHeaderCell: (props, _column, i, columns) => ({
    ...props,
    xstyle: [props.xstyle, i === 0 && styles.headStart, i === columns.length - 1 && styles.headEnd],
  }),
  transformBodyCell: (props, _column, _item, i) =>
    i === 0 ? { ...props, xstyle: [props.xstyle, styles.row(layout.tableRow)] } : props,
};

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

/** The table's own columns over grey lines, with a button in the column `actions`. */
const shapesOf = <T extends Row>(columns: TableColumn<T>[], isTwoLines: boolean) =>
  columns.map(({ key, header, width, align }, i): TableColumn<ShapeRow> => ({
    key,
    header,
    width,
    align,
    renderCell: ({ id }) => {
      if (key === "actions")
        return <HStack hAlign={align === "end" ? "end" : "start"}>{buttonShape}</HStack>;
      const leading = isTwoLines ? foldedLines : firstLines;
      return (i === 0 ? leading : otherLines)[Number(id)];
    },
  }));

/** What the page reads for the table: `undefined` while the rows are on their way. */
export type TableState<T> = {
  rows: T[] | undefined;
  /** Names the rows on their way for a screen reader. */
  loadingLabel?: string;
  /** In place of a table without rows. */
  empty?: ReactNode;
  /** A row's first cell has a second line. */
  isTwoLines?: boolean;
};

/** Its frame and density follow the window; which columns there is room for is the page's to say. */
export function DataTable<T extends Row>({
  rows,
  loadingLabel,
  empty,
  isTwoLines = false,
  columns,
  inCard,
  plugins,
  ...table
}: TableState<T> & {
  columns: TableColumn<T>[];
  /** The card around it is the page's own, which also says whether it is drawn as on a phone. */
  inCard?: { isPhone: boolean };
} & Pick<TableProps<T>, "idKey" | "plugins" | "rowCount">) {
  const isPhoneWindow = useMediaQuery(layout.phone);
  const isPhone = inCard?.isPhone ?? isPhoneWindow;
  if (rows?.length === 0 && empty !== undefined) return empty;
  const look = {
    density: isPhone ? roles.table.phoneDensity : roles.table.density,
    dividers: "rows",
    textOverflow: "truncate",
  } as const;
  const own = isPhone ? undefined : { roomy };
  const drawn = rows ? (
    <Table<T>
      data={rows}
      columns={columns}
      hasHover
      plugins={{ ...plugins, ...(own as Record<string, TablePlugin<T>> | undefined) }}
      {...look}
      {...table}
    />
  ) : (
    // Named once for a screen reader; the grey shapes inside say nothing.
    <VStack role="status" aria-busy aria-label={loadingLabel}>
      <Table<ShapeRow>
        data={shapeRows}
        columns={shapesOf(columns, isTwoLines)}
        idKey="id"
        plugins={own as Record<string, TablePlugin<ShapeRow>> | undefined}
        {...look}
      />
    </VStack>
  );
  return inCard ? drawn : <TableFrame isPhone={isPhone}>{drawn}</TableFrame>;
}
