// Client keys: one flat table, one row a key, under the page's title, its add button and a search.
import { useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Table, pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { AddButton } from "../../app/AddButton.tsx";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useClientKeys } from "../../app/serverQueries.ts";
import { useHashParams } from "../../app/useHashRoute.ts";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { ResultCount } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import type { ClientKey } from "../../lib/api/clientKeys.ts";
import { keyName, keysMatching } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { useWidth } from "../../components/useWidth.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AddKeyDialog } from "./AddKeyDialog.tsx";
import { KeyActions, type Revealed } from "./KeyActions.tsx";
import { RenameKeyDialog } from "./RenameKeyDialog.tsx";
import { RevokeKeyDialog } from "./RevokeKeyDialog.tsx";

type Asked = { resource: ClientKey; name: string };
/** A rename also gets the keys the table shows in full. */
type Renamed = Asked & { held: string[] };

/** The name over the masked key, or the masked key alone; a shown key takes its place. */
function KeyCell({ resource, shown }: { resource: ClientKey; shown: ReactNode }) {
  const name = resource.description?.trim();
  const key = (
    <Text
      type={roles.textType.identifier}
      color={name ? "secondary" : undefined}
      wordBreak="break-word"
    >
      {shown}
    </Text>
  );
  if (!name) return key;
  return (
    <VStack gap={1}>
      <Text wordBreak="break-word">{name}</Text>
      {key}
    </VStack>
  );
}

/** The table's columns; keys stay masked until a row's menu shows one. */
function useKeyColumns(
  isNarrow: boolean,
  onRename: (asked: Renamed) => void,
  onRevoke: (asked: Asked) => void,
): TableColumn<ClientKey>[] {
  const [, setParams] = useHashParams();
  const [shown, setShown] = useState<Record<string, Revealed | undefined>>({});
  const held = () => Object.values(shown).flatMap((revealed) => (revealed ? [revealed.key] : []));
  const fullOf = (resource: ClientKey) =>
    shown[resource.id]?.rev === resource.rev ? shown[resource.id]?.key : undefined;
  return [
    {
      key: "key",
      header: t("keys.table.key"),
      width: proportional(1, { minWidth: layout.columns.word }),
      renderCell: (resource) => (
        <KeyCell resource={resource} shown={fullOf(resource) ?? resource.masked_key} />
      ),
    },
    {
      key: "actions",
      header: <VisuallyHidden>{t("keys.table.actions")}</VisuallyHidden>,
      width: pixel(isNarrow ? layout.columns.actionsNarrow : layout.columns.actions),
      align: "end",
      renderCell: (resource) => (
        <KeyActions
          resource={resource}
          name={keyName(resource)}
          isShown={fullOf(resource) !== undefined}
          isNarrow={isNarrow}
          onShow={(value) => setShown((was) => ({ ...was, [resource.id]: value }))}
          onSetUp={() => setParams({ open: "use", key: resource.id }, "push")}
          onRename={() => onRename({ resource, name: keyName(resource), held: held() })}
          onRevoke={() => onRevoke({ resource, name: keyName(resource) })}
        />
      ),
    },
  ];
}

/** The keys the search leaves, or why there is no row: on their way, none yet, none found. */
function KeyList({
  keys,
  columns,
  search,
  isPending,
  onClear,
}: {
  keys: ClientKey[] | undefined;
  columns: TableColumn<ClientKey>[];
  search: string;
  isPending: boolean;
  onClear: () => void;
}) {
  if (isPending)
    return (
      <LoadingTable
        label={t("app.read.loading", { what: t("keys.page.what") })}
        columns={columns}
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

export default function ClientKeys() {
  const query = useClientKeys();
  const keys = query.data?.resources;
  // In the address, so "Go to page" can open it from anywhere.
  const [{ open }, setParams] = useHashParams();
  const [renaming, setRenaming] = useState<Renamed | null>(null);
  const [revoking, setRevoking] = useState<Asked | null>(null);
  // Not in the address: a pasted key would land in the browser's history.
  const [search, setSearch] = useState("");
  // The rows are a phone's also where the side nav leaves the table no more room.
  const [listRef, width] = useWidth();
  const isNarrow = useMediaQuery(layout.phone) || (width > 0 && width < layout.keysNarrowBelow);
  const columns = useKeyColumns(isNarrow, setRenaming, setRevoking);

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
      <VStack ref={listRef}>
        <KeyList
          keys={keys}
          columns={columns}
          search={search}
          isPending={query.isPending}
          onClear={() => setSearch("")}
        />
      </VStack>
      {open === "add" && <AddKeyDialog onClose={() => setParams({ open: undefined }, "push")} />}
      {renaming && <RenameKeyDialog {...renaming} onClose={() => setRenaming(null)} />}
      {revoking && <RevokeKeyDialog {...revoking} onClose={() => setRevoking(null)} />}
    </PageFrame>
  );
}
