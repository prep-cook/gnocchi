// The key groups on the Accounts list's frame (table-inbox): one row per group under the header of
// what it asks of the operator, its family on the second line, every row a doorway to the detail
// panel (click, Enter or Space; Escape closes it; the arrows, Home and End move between rows),
// the open row one step past hover, and at its end the one action that moves the group on. The
// columns are as wide as Accounts'; below the list's stacking width (a phone) each row is one
// summary cell, as there. A server holds a handful of groups, so the list is not windowed.
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Table, type TableColumn, type TablePlugin } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { GroupHeader } from "../../components/GroupHeader.tsx";
import { familyName } from "../../components/keyFamilies.ts";
import { listColumns, type ListShape } from "../../components/listShape.ts";
import { ListSkeleton } from "../../components/loadingRows.tsx";
import { ProviderLabel } from "../../components/ProviderIcon.tsx";
import { RequestSparkline } from "../../components/RequestSparkline.tsx";
import { isRowItself, onRowKey, rowAt, useReturnFocus } from "../../components/rowKeys.ts";
import { rowStyles } from "../../components/rowStyles.ts";
import { StatusLamp } from "../../components/StatusLamp.tsx";
import { stepName } from "../../components/steps.ts";
import { TwoLines } from "../../components/TwoLines.tsx";
import { t } from "../../lib/i18n.ts";
import { showOf, type Entry } from "../../lib/providerGroups.ts";
import type { KeyStep } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";
import type { Item } from "./list.ts";
import { endpointParts, MiddleText } from "./MiddleText.tsx";
import { keyWords, reasonOf, statusOf } from "./words.ts";

/**
 * The family, then a custom endpoint, cut in the middle so its last path segment shows. Only a
 * custom endpoint earns the part after the family: the default would read the same on every row.
 */
function GroupLine({ entry }: { entry: Entry }) {
  const family = familyName(entry.family);
  const url = entry.group["base-url"];
  const parts = url ? endpointParts(url) : null;
  return (
    <ProviderLabel provider={entry.family} size="xsm" color="secondary">
      {parts ? (
        <MiddleText head={`${family} · ${parts.head}`} tail={parts.tail} isSecondary />
      ) : (
        <Text type={roles.textType.supporting} color="secondary" maxLines={1}>
          {family}
        </Text>
      )}
    </ProviderLabel>
  );
}

function Name({ entry }: { entry: Entry }) {
  return (
    <Text type={roles.textType.body} maxLines={1}>
      {entry.name}
    </Text>
  );
}

function State({ entry }: { entry: Entry }) {
  const { status, label } = statusOf(entry);
  const reason = reasonOf(entry);
  return (
    <VStack gap={0.5}>
      <HStack gap={2} vAlign="center" wrap="nowrap">
        <StatusLamp status={status} label={label} isLabelHidden />
        <Text type={roles.textType.body} maxLines={1}>
          {label}
        </Text>
      </HStack>
      {reason && (
        <Text type={roles.textType.supporting} color="secondary" maxLines={2} hasTabularNumbers>
          {reason}
        </Text>
      )}
    </VStack>
  );
}

function Keys({ entry }: { entry: Entry }) {
  const [count, failing] = keyWords(entry);
  return (
    <TwoLines
      first={
        <Text type={roles.textType.body} hasTabularNumbers>
          {count}
        </Text>
      }
      second={failing}
    />
  );
}

function Requests({ entry }: { entry: Entry }) {
  if (!entry.traffic)
    return (
      <Text type={roles.textType.supporting} color="secondary">
        {t("app.quota.notReported")}
      </Text>
    );
  return <RequestSparkline buckets={entry.traffic} times={entry.traffic.times} />;
}

/** What the action at a row's end does. */
export type RowActions = {
  open: (entry: Entry) => void;
  edit: (entry: Entry) => void;
  /** A write is on its way, and one at a time is sent. */
  isBusy: boolean;
};

/** The one step that moves this group on; one that serves, is unknown or switched off has none. */
function NextStep({ entry, actions }: { entry: Entry; actions: RowActions }) {
  switch (showOf(entry)) {
    case "noKeys":
    case "noModels":
      return (
        <Button
          label={entry.keys.length ? t("providers.row.addModels") : t("keys.page.add")}
          size="sm"
          isDisabled={actions.isBusy}
          onClick={() => actions.edit(entry)}
        />
      );
    case "failing":
    case "someFailing":
      return <Button label={t("triage.row.why")} size="sm" onClick={() => actions.open(entry)} />;
    default:
      return null;
  }
}

/**
 * The phone's summary row: the name and the state with the action beside them, then the family and
 * endpoint, then the keys, each on a line of its own.
 */
function Summary({ entry, actions }: { entry: Entry; actions: RowActions }) {
  return (
    <VStack gap={0.5}>
      <HStack gap={2} vAlign="start" wrap="nowrap">
        <StackItem size="fill">
          <VStack gap={0.5}>
            <Name entry={entry} />
            <State entry={entry} />
          </VStack>
        </StackItem>
        <StackItem size="static">
          <NextStep entry={entry} actions={actions} />
        </StackItem>
      </HStack>
      <GroupLine entry={entry} />
      <Text type={roles.textType.supporting} color="secondary" maxLines={1} hasTabularNumbers>
        {keyWords(entry).filter(Boolean).join(t("triage.row.join"))}
      </Text>
    </VStack>
  );
}

/** Each column's width and header, the same for the list and its skeleton. */
const columns = {
  group: { width: listColumns.name, header: () => t("providers.table.group") },
  state: { width: listColumns.state, header: () => t("triage.columns.state") },
  keys: { width: listColumns.quota, header: () => t("providers.table.key") },
  requests: { width: listColumns.requests, header: () => t("providers.table.requests") },
  next: { width: listColumns.next, header: () => t("triage.columns.next") },
} as const;
type Key = keyof typeof columns;

const keysOf: Record<ListShape, readonly Key[]> = {
  wide: ["group", "state", "keys", "requests", "next"],
  tight: ["group", "state", "keys", "next"],
  stacked: ["group"],
};

const headsOf = (shape: ListShape) =>
  keysOf[shape].map((key) => ({
    key,
    header: columns[key].header(),
    width: shape === "stacked" ? listColumns.stacked : columns[key].width,
  }));

function columnsOf(shape: ListShape, actions: RowActions): TableColumn<Item>[] {
  const cells: Record<Key, (entry: Entry) => ReactNode> = {
    group: (e) =>
      shape === "stacked" ? (
        <Summary entry={e} actions={actions} />
      ) : (
        <TwoLines first={<Name entry={e} />} second={<GroupLine entry={e} />} />
      ),
    state: (e) => <State entry={e} />,
    keys: (e) => <Keys entry={e} />,
    requests: (e) => <Requests entry={e} />,
    next: (e) => <NextStep entry={e} actions={actions} />,
  };
  return headsOf(shape).map((head): TableColumn<Item> => ({
    ...head,
    align: head.key === "next" ? "end" : "start",
    renderCell: (item) => (item.kind === "entry" ? cells[head.key](item.entry) : null),
  }));
}

type TableProps = {
  items: Item[];
  onFold: (step: KeyStep) => void;
  openId: string;
  onToggle: (entry: Entry) => void;
  actions: RowActions;
  shape: ListShape;
};

/** The template's row activation, and the headers. */
function useRowPlugin({ openId, onToggle, onFold }: TableProps, moveTo: (order: number) => void) {
  return useMemo<TablePlugin<Item>>(
    () => ({
      transformBodyRow: (props, item) => {
        if (item.kind === "step")
          return {
            ...props,
            htmlProps: { ...props.htmlProps, "data-step": item.key },
            children: (
              <GroupHeader
                step={item.step}
                count={item.ids.length}
                label={t("providers.table.step", {
                  step: stepName(item.step),
                  count: item.ids.length,
                })}
                isFolded={item.isFolded}
                onFold={onFold}
              />
            ),
          };
        const { entry, key, order } = item;
        const isOpen = key === openId;
        return {
          ...props,
          htmlProps: {
            ...props.htmlProps,
            "data-index": order,
            "data-group": key,
            tabIndex: 0,
            "aria-current": isOpen ? true : undefined,
            onClick: (event) => {
              if (isRowItself(event.target)) onToggle(entry);
            },
            onKeyDown: (event) =>
              onRowKey(event, { index: order, isOpen, toggle: () => onToggle(entry) }, moveTo),
          },
          xstyle: props.xstyle.concat(
            isOpen ? [rowStyles.clickableRow, rowStyles.activeRow] : rowStyles.clickableRow,
          ),
        };
      },
    }),
    [openId, onToggle, onFold, moveTo],
  );
}

export function ProviderTable(props: TableProps) {
  const { items, openId, shape, actions } = props;
  const [holder, setHolder] = useState<HTMLElement | null>(null);
  const listed = items.filter((item) => item.kind === "entry").length;
  const moveTo = useCallback(
    (order: number) => rowAt(holder, Math.max(0, Math.min(listed - 1, order)))?.focus(),
    [holder, listed],
  );
  // The group's own row, or the header it is folded under.
  const rowOf = useCallback(
    (id: string) => {
      const folded = items.find((i) => i.kind === "step" && i.isFolded && i.ids.includes(id));
      const row = folded
        ? `tr[data-step="${folded.key}"] button`
        : `tr[data-group="${CSS.escape(id)}"]`;
      return holder?.querySelector<HTMLElement>(`tbody ${row}`) ?? null;
    },
    [holder, items],
  );
  const reveal = useCallback((id: string) => !!rowOf(id), [rowOf]);
  useReturnFocus(openId, reveal, rowOf);
  const plugin = useRowPlugin(props, moveTo);
  const plugins = useMemo(() => ({ rows: plugin }), [plugin]);
  return (
    <VStack gap={0} ref={setHolder}>
      <Table<Item>
        data={items}
        columns={columnsOf(shape, actions)}
        idKey="key"
        density={roles.table.density}
        dividers="rows"
        hasHover
        verticalAlign="top"
        plugins={plugins}
      />
    </VStack>
  );
}

/** The list's shape until its first reads have ended: its columns over the shared skeleton rows. */
export const ProviderTableSkeleton = ({ shape }: { shape: ListShape }) => (
  <ListSkeleton label={t("providers.page.loading")} isGrouped columns={headsOf(shape)} />
);
