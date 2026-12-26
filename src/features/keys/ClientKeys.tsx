// Client keys: one flat table, one row a key, under the page's title, its add button and a search.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { TextInput } from "@astryxdesign/core/TextInput";
import { AddButton } from "../../app/AddButton.tsx";
import { PageFrame } from "../../app/PageFrame.tsx";
import { serverKeys, useClientKeys, useClientKeyUsage } from "../../app/serverQueries.ts";
import { useHashParams } from "../../app/useHashRoute.ts";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { ResultCount } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import type { ClientKey, ClientKeyUsage } from "../../lib/api/clientKeys.ts";
import { keysMatching } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { useWidth } from "../../components/useWidth.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AddKeyDialog } from "./AddKeyDialog.tsx";
import { useKeyColumns, type Asked, type Edited, type Rows } from "./columns.tsx";
import { EditKeyDialog } from "./EditKeyDialog.tsx";
import type { Shape } from "./KeyActions.tsx";
import { isBehind, resetWords } from "./limits.ts";
import { RevokeKeyDialog } from "./RevokeKeyDialog.tsx";
import { useKeySwitch } from "./useKeySwitch.ts";

/** The keys the search leaves, or why there is no row: on their way, none yet, none found. */
function KeyList({
  keys,
  columns,
  search,
  isPending,
  lines,
  onClear,
}: {
  keys: ClientKey[] | undefined;
  columns: TableColumn<ClientKey>[];
  search: string;
  isPending: boolean;
  lines: 1 | 2;
  onClear: () => void;
}) {
  if (isPending)
    return (
      <LoadingTable
        label={t("app.read.loading", { what: t("keys.page.what") })}
        columns={columns}
        lines={lines}
      />
    );
  if (!keys) return null;
  if (!keys.length)
    return (
      <EmptyState
        icon={<Icon icon={icons.keys} size="lg" />}
        title={t("keys.empty.title")}
        description={t("keys.empty.description")}
        headingLevel={roles.heading.section}
      />
    );
  const found = keysMatching(keys, search);
  if (!found.length)
    return (
      <EmptyState
        icon={<Icon icon={icons.search} size="lg" />}
        title={t("keys.search.noMatch")}
        headingLevel={roles.heading.section}
        actions={<Button label={t("keys.search.clear")} onClick={onClear} />}
      />
    );
  return (
    <Table<ClientKey>
      data={found}
      columns={columns}
      idKey="id"
      density={roles.table.density}
      dividers="rows"
      hasHover
    />
  );
}

/** How the table is drawn: it also narrows beside the side nav. */
function useShape() {
  const [ref, width] = useWidth();
  const isPhone = useMediaQuery(layout.phone);
  const isBelow = (limit: number) => width > 0 && width < limit;
  const shape: Shape =
    isPhone || isBelow(layout.keysNarrowBelow)
      ? "narrow"
      : isBelow(layout.keysTightBelow)
        ? "tight"
        : "wide";
  return [ref, shape] as const;
}

/**
 * Only the usage is polled. When a report shows that the keys the page holds are behind, they are
 * read again, once for that report.
 */
function useCatchUp(
  keys: ClientKey[] | undefined,
  reports: ClientKeyUsage[] | undefined,
  readAt: number,
) {
  const queryClient = useQueryClient();
  const asked = useRef<ClientKeyUsage[]>(undefined);
  useEffect(() => {
    if (!keys || !reports || asked.current === reports || !isBehind(keys, reports, readAt)) return;
    asked.current = reports;
    // The keys alone, and a read that a write has under way is left to finish.
    void queryClient.invalidateQueries(
      { queryKey: serverKeys.clientKeys, exact: true },
      { cancelRefetch: false },
    );
  }, [keys, reports, readAt, queryClient]);
}

/** The keys and where each stands, read apart; the rows wait for both. */
function useKeyRows() {
  const query = useClientKeys();
  const usage = useClientKeyUsage();
  useCatchUp(query.data?.resources, usage.data, usage.dataUpdatedAt);
  return {
    query,
    usage,
    keys: query.data?.resources,
    reports: new Map(usage.data?.map((report) => [report.id, report])),
    now: Math.max(query.dataUpdatedAt, usage.dataUpdatedAt),
    isPending: query.isPending || usage.isPending,
  };
}

/** What a row opens: its edit form, or the question before it is revoked. */
function useRowDialogs(reports: Rows["reports"]) {
  const [editing, setEditing] = useState<Edited | null>(null);
  const [revoking, setRevoking] = useState<Asked | null>(null);
  const dialogs = (
    <>
      {editing && (
        <EditKeyDialog
          {...editing}
          nextReset={resetWords(reports.get(editing.resource.id)?.resets_at)}
          onClose={() => setEditing(null)}
        />
      )}
      {revoking && <RevokeKeyDialog {...revoking} onClose={() => setRevoking(null)} />}
    </>
  );
  return { dialogs, onEdit: setEditing, onRevoke: setRevoking };
}

export default function ClientKeys() {
  const { query, usage, keys, reports, now, isPending } = useKeyRows();
  // In the address, so "Go to page" can open it from anywhere.
  const [{ open }, setParams] = useHashParams();
  // Not in the address: a pasted key would land in the browser's history.
  const [search, setSearch] = useState("");
  const [listRef, shape] = useShape();
  const { dialogs, onEdit, onRevoke } = useRowDialogs(reports);
  const keySwitch = useKeySwitch();
  const columns = useKeyColumns({ shape, reports, now, keySwitch, onEdit, onRevoke });

  return (
    <PageFrame
      title={t("keys.page.title")}
      actions={
        <AddButton label={t("keys.page.add")} onClick={() => setParams({ open: "add" }, "push")} />
      }
      toolbar={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <StackItem size="fill">
            <TextInput
              label={t("keys.search.field")}
              isLabelHidden
              placeholder={t("keys.search.field")}
              startIcon={icons.search}
              hasClear
              value={search}
              onChange={setSearch}
            />
          </StackItem>
          <ResultCount
            count={search && keys?.length ? keysMatching(keys, search).length : undefined}
            onClear={() => setSearch("")}
          />
        </HStack>
      }
    >
      {query.isError && (
        <ReadError
          error={query.error}
          what={t("keys.page.what")}
          retry={() => void query.refetch()}
        />
      )}
      {usage.isError && (
        <ReadError
          error={usage.error}
          what={t("keys.page.usageRead")}
          retry={() => void usage.refetch()}
        />
      )}
      <VStack ref={listRef}>
        <KeyList
          keys={keys}
          columns={columns}
          search={search}
          isPending={isPending}
          lines={shape === "wide" ? 1 : 2}
          onClear={() => setSearch("")}
        />
      </VStack>
      {open === "add" && <AddKeyDialog onClose={() => setParams({ open: undefined }, "push")} />}
      {dialogs}
    </PageFrame>
  );
}
