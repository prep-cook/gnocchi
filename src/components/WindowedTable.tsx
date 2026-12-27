// A table that can be long. Only the rows in view are drawn, and the open and focused ones wherever
// they are, between spacer rows as tall as those left out.
import { useCallback, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { VStack } from "@astryxdesign/core/Layout";
import { TableCell, type TableColumn, type TablePlugin } from "@astryxdesign/core/Table";
import { DataTable, type TableState } from "./DataTable.tsx";
import { scrollParent, useScrollMargin } from "./useScrollMargin.ts";
import { useTouched } from "./useTouched.ts";
import { itemsOf, withHeld, type Item } from "./windowed.ts";

const styles = stylex.create({
  spacer: (height: number) => ({ height, paddingBlock: 0 }),
});

// First guesses for the heights; every drawn row is measured, so they only steer the scrollbar
// until then.
const ROW_ESTIMATE = 53;
const TWO_LINES_ESTIMATE = 61;
const OVERSCAN = 8;

/** What the virtualizer measures, and the spacers. */
const windowPlugin = <R,>(
  measure: (el: HTMLTableRowElement | null) => void,
): TablePlugin<Item<R>> => ({
  transformBodyRow: (props, item) =>
    item.row
      ? {
          ...props,
          ref: measure,
          // The table counts its rows on from the first, which is wrong past a spacer.
          htmlProps: {
            ...props.htmlProps,
            "data-index": item.index,
            "aria-rowindex": item.index + 1,
          },
        }
      : {
          ...props,
          htmlProps: { ...props.htmlProps, "aria-hidden": true },
          children: <TableCell colSpan={999} xstyle={styles.spacer(item.height)} />,
        },
});

/** The rows in view and the held ones, with spacers as tall as those left out. */
function useWindow<R>(rows: R[], keys: string[], estimate: number, held: readonly string[]) {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const anchor = useCallback((el: HTMLElement | null) => {
    setScroller(scrollParent(el));
    setBody(el?.querySelector("tbody") ?? null);
  }, []);
  const margin = useScrollMargin(scroller, body);
  // eslint-disable-next-line react-hooks/incompatible-library -- the virtualizer's functions are read on every render, which is what this table wants
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller,
    estimateSize: () => estimate,
    overscan: OVERSCAN,
    scrollMargin: margin,
    getItemKey: (i) => keys[i],
    rangeExtractor: (range) => withHeld(defaultRangeExtractor(range), keys, held),
  });
  const drawn = virtualizer.getVirtualItems();
  // Nothing is drawn before the scroller is known; a spacer then would only flash.
  const size = drawn.length ? virtualizer.getTotalSize() : 0;
  const items = itemsOf(rows, keys, drawn, { top: margin, size });
  return { anchor, items, measure: virtualizer.measureElement };
}

type Props<R extends Record<string, unknown>> = {
  keyOf: (row: R) => string;
  columns: TableColumn<R>[];
  /** The key of the row whose details are open. */
  openKey?: string;
  plugins?: Record<string, TablePlugin<Item<R>>>;
} & TableState<R>;

/** The window reads the table's place where it is mounted, so it stands only over rows. */
export function WindowedTable<R extends Record<string, unknown>>({ rows, ...props }: Props<R>) {
  if (rows?.length) return <WindowedRows {...props} rows={rows} />;
  const { loadingLabel, empty, columns, isTwoLines } = props;
  return <DataTable<R> {...{ rows, loadingLabel, empty, columns, isTwoLines }} />;
}

function WindowedRows<R extends Record<string, unknown>>({
  rows,
  keyOf,
  columns,
  openKey = "",
  isTwoLines,
  plugins,
}: Props<R> & { rows: R[] }) {
  const keys = rows.map(keyOf);
  const [touched, setTouched] = useTouched(openKey);
  const estimate = isTwoLines ? TWO_LINES_ESTIMATE : ROW_ESTIMATE;
  const { anchor, items, measure } = useWindow(rows, keys, estimate, [openKey, touched]);
  return (
    <VStack
      gap={0}
      ref={anchor}
      onFocusCapture={(event) => {
        const at = event.target.closest<HTMLElement>("tr[data-index]")?.dataset.index;
        if (at) setTouched(keys[Number(at)] ?? "");
      }}
    >
      <DataTable<Item<R>>
        rows={items}
        columns={columns.map((column) => ({
          ...column,
          renderCell: ({ row }: Item<R>) => row && column.renderCell?.(row),
        }))}
        idKey="key"
        plugins={{ ...plugins, window: windowPlugin<R>(measure) }}
        rowCount={rows.length}
      />
    </VStack>
  );
}
