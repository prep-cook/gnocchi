// The columns of the account list and what each cell writes. They follow the room the list has, as
// table-inbox's do: wide, all five; tight (beside the open panel), without the requests; stacked (a
// phone), one summary cell per row with the name first.
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import type { TableColumn, useTableSelectionState } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { QuotaLines, quotaWords, reasonLine, StateWord } from "../../components/AccountFacts.tsx";
import { listColumns, type ListShape } from "../../components/listShape.ts";
import { ListSkeleton } from "../../components/loadingRows.tsx";
import { useAvailable } from "../../components/MissingActions.tsx";
import { ProviderLabel } from "../../components/ProviderIcon.tsx";
import { RequestSparkline } from "../../components/RequestSparkline.tsx";
import { TwoLines } from "../../components/TwoLines.tsx";
import type { Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { stepOf } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";
import type { Item } from "./entries.ts";

/** What the action at a row's end does. */
export type RowActions = {
  connect: () => void;
  open: (row: Row) => void;
  enable: (row: Row) => void;
  isEnabling: (key: string) => boolean;
};

export type Selection = ReturnType<typeof useTableSelectionState<Row>>["selectionConfig"];

/** The one step that moves this account on; one that waits or serves has none. */
function NextStep({ row, actions }: { row: Row; actions: RowActions }) {
  const isAvailable = useAvailable();
  const step = stepOf(row.view);
  if (step === "off")
    return (
      <Button
        label={t("accounts.actions.enable")}
        size="sm"
        isLoading={actions.isEnabling(row.key)}
        isDisabled={!isAvailable(routes.batchCredentials)}
        onClick={() => actions.enable(row)}
      />
    );
  if (step !== "act") return null;
  return row.view.state.state === "signIn" ? (
    <Button label={t("triage.row.signIn")} size="sm" onClick={actions.connect} />
  ) : (
    <Button label={t("triage.row.why")} size="sm" onClick={() => actions.open(row)} />
  );
}

function Name({ row }: { row: Row }) {
  return (
    <Text type={roles.textType.body} maxLines={1}>
      {row.name}
    </Text>
  );
}

/** The account's second line: provider and plan, then its note, cut at one line. */
function AccountLine({ row: r }: { row: Row }) {
  const line = [
    [label(r.provider), r.account.id_token?.plan_type].filter(Boolean).join(" "),
    r.account.note,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <ProviderLabel provider={r.provider} size="xsm" color="secondary">
      <Text type={roles.textType.supporting} color="secondary" maxLines={1}>
        {line}
      </Text>
    </ProviderLabel>
  );
}

function State({ row, now }: { row: Row; now: number }) {
  const reason = reasonLine(row, now);
  return (
    <VStack gap={0.5}>
      <StateWord row={row} now={now} />
      {reason && (
        <Text type={roles.textType.supporting} color="secondary" maxLines={2} hasTabularNumbers>
          {reason}
        </Text>
      )}
    </VStack>
  );
}

/**
 * The phone's summary row: the name and the state with the action beside them, then the provider
 * and the quota, each on a line of its own, so a long note never pushes the quota down.
 */
function Summary({ row, now, actions }: { row: Row; now: number; actions: RowActions }) {
  const quota = quotaWords(row);
  return (
    <VStack gap={0.5}>
      <HStack gap={2} vAlign="start" wrap="nowrap">
        <StackItem size="fill">
          <VStack gap={0.5}>
            <Name row={row} />
            <State row={row} now={now} />
          </VStack>
        </StackItem>
        <StackItem size="static">
          <NextStep row={row} actions={actions} />
        </StackItem>
      </HStack>
      <AccountLine row={row} />
      {quota && (
        <Text type={roles.textType.supporting} color="secondary" maxLines={1} hasTabularNumbers>
          {quota}
        </Text>
      )}
    </VStack>
  );
}

function Requests({ row }: { row: Row }) {
  return row.buckets ? (
    <RequestSparkline buckets={row.buckets} times={row.times} />
  ) : (
    <Text type={roles.textType.supporting} color="secondary">
      {t("app.quota.notReported")}
    </Text>
  );
}

/** Each column's width, header and place, the same for the list and its skeleton. */
const columns = {
  account: { width: listColumns.name, header: () => t("accounts.columns.account") },
  state: { width: listColumns.state, header: () => t("triage.columns.state") },
  quota: { width: listColumns.quota, header: () => t("triage.columns.quota") },
  requests: { width: listColumns.requests, header: () => t("accounts.columns.requests") },
  next: { width: listColumns.next, header: () => t("triage.columns.next") },
} as const;
type Key = keyof typeof columns;

const keysOf: Record<ListShape, readonly Key[]> = {
  wide: ["account", "state", "quota", "requests", "next"],
  tight: ["account", "state", "quota", "next"],
  stacked: ["account"],
};

const widthOf = (key: Key, shape: ListShape) =>
  shape === "stacked" ? listColumns.stacked : columns[key].width;

/** The header of the name column: the box that selects every listed account, folded ones too. */
function SelectAll({ selection, isAll }: { selection: Selection; isAll: boolean }) {
  return (
    <HStack gap={2} vAlign="center">
      <CheckboxInput
        label={t("accounts.table.selectShown")}
        isLabelHidden
        value={isAll ? true : selection.getIsIndeterminate?.() ? "indeterminate" : false}
        onChange={(checked) => selection.onSelectAll({ isAllSelected: checked })}
      />
      {t("accounts.columns.account")}
    </HStack>
  );
}

function Selectable({
  row,
  selection,
  children,
}: {
  row: Row;
  selection: Selection;
  children: ReactNode;
}) {
  return (
    <HStack gap={2} vAlign="start">
      <CheckboxInput
        label={t("accounts.table.select", { name: row.name })}
        isLabelHidden
        value={selection.getIsItemSelected(row)}
        onChange={(checked) => selection.onSelectItem({ item: row, isSelected: checked })}
      />
      <StackItem size="fill">{children}</StackItem>
    </HStack>
  );
}

export function columnsOf({
  selection,
  isAll,
  now,
  shape,
  actions,
}: {
  selection: Selection;
  isAll: boolean;
  now: number;
  shape: ListShape;
  actions: RowActions;
}): TableColumn<Item>[] {
  const cells: Record<Key, (row: Row) => ReactNode> = {
    account: (row) => (
      <Selectable row={row} selection={selection}>
        {shape === "stacked" ? (
          <Summary row={row} now={now} actions={actions} />
        ) : (
          <TwoLines first={<Name row={row} />} second={<AccountLine row={row} />} />
        )}
      </Selectable>
    ),
    state: (row) => <State row={row} now={now} />,
    quota: (row) => <QuotaLines row={row} />,
    requests: (row) => <Requests row={row} />,
    next: (row) => <NextStep row={row} actions={actions} />,
  };
  return keysOf[shape].map((key): TableColumn<Item> => ({
    key,
    width: widthOf(key, shape),
    align: key === "next" ? "end" : "start",
    header:
      key === "account" ? <SelectAll selection={selection} isAll={isAll} /> : columns[key].header(),
    renderCell: (item) => (item.kind === "account" ? cells[key](item.row) : null),
  }));
}

/** The list's shape while the first read is pending: its columns over skeleton rows. */
export function LoadingTable({ shape }: { shape: ListShape }) {
  return (
    <ListSkeleton
      label={t("accounts.page.loading")}
      isGrouped
      columns={keysOf[shape].map((key) => ({
        key,
        header: columns[key].header(),
        width: widthOf(key, shape),
      }))}
    />
  );
}
