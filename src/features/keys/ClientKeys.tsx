// Client keys: one flat table, one row a key, under the page's title and its add button.
import { useState } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { Table, pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { AddButton } from "../../app/AddButton.tsx";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useClientKeys } from "../../app/serverQueries.ts";
import { useHashParams } from "../../app/useHashRoute.ts";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import type { ClientKey } from "../../lib/api/clientKeys.ts";
import { keyName } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AddKeyDialog } from "./AddKeyDialog.tsx";
import { KeyActions, type Revealed } from "./KeyActions.tsx";
import { RevokeKeyDialog } from "./RevokeKeyDialog.tsx";

type Revoking = { resource: ClientKey; name: string };

/** The table's columns; keys stay masked until a row's menu shows one. */
function useKeyColumns(
  keys: ClientKey[],
  onRevoke: (revoking: Revoking) => void,
): TableColumn<ClientKey>[] {
  const [, setParams] = useHashParams();
  const [shown, setShown] = useState<Record<string, Revealed | undefined>>({});
  const isNarrow = useMediaQuery(layout.phone);
  const nameOf = (resource: ClientKey) => keyName(resource, keys.indexOf(resource));
  const fullOf = (resource: ClientKey) =>
    shown[resource.id]?.rev === resource.rev ? shown[resource.id]?.key : undefined;
  return [
    {
      key: "key",
      header: t("keys.table.key"),
      width: proportional(1),
      renderCell: (resource) => (
        <Text type={roles.textType.identifier} wordBreak="break-word">
          {fullOf(resource) ?? nameOf(resource)}
        </Text>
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
          name={nameOf(resource)}
          isShown={fullOf(resource) !== undefined}
          isNarrow={isNarrow}
          onShow={(value) => setShown((was) => ({ ...was, [resource.id]: value }))}
          onSetUp={() => setParams({ open: "use", key: resource.id }, "push")}
          onRevoke={() => onRevoke({ resource, name: nameOf(resource) })}
        />
      ),
    },
  ];
}

export default function ClientKeys() {
  const query = useClientKeys();
  const keys = query.data?.resources;
  // In the address, so "Go to page" can open it from anywhere.
  const [{ open }, setParams] = useHashParams();
  const [revoking, setRevoking] = useState<Revoking | null>(null);
  const columns = useKeyColumns(keys ?? [], setRevoking);

  return (
    <PageFrame
      title={t("keys.page.title")}
      actions={
        <AddButton label={t("keys.page.add")} onClick={() => setParams({ open: "add" }, "push")} />
      }
    >
      {query.isError && (
        <ReadError
          error={query.error}
          what={t("keys.page.what")}
          retry={() => void query.refetch()}
        />
      )}
      {query.isPending && (
        <LoadingTable
          label={t("app.read.loading", { what: t("keys.page.what") })}
          columns={columns}
        />
      )}
      {keys?.length === 0 && (
        <EmptyState
          icon={<Icon icon={icons.keys} size="lg" />}
          title={t("keys.empty.title")}
          description={t("keys.empty.description")}
          headingLevel={roles.heading.section}
        />
      )}
      {!!keys?.length && (
        <Table<ClientKey>
          data={keys}
          columns={columns}
          idKey="id"
          density={roles.table.density}
          dividers="rows"
          hasHover
        />
      )}
      {open === "add" && <AddKeyDialog onClose={() => setParams({ open: undefined }, "push")} />}
      {revoking && <RevokeKeyDialog {...revoking} onClose={() => setRevoking(null)} />}
    </PageFrame>
  );
}
