// The accounts of one provider: one table, whose rows open their details.
import { useState, type ReactNode } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { pixel } from "@astryxdesign/core/Table";
import { TextInput } from "@astryxdesign/core/TextInput";
import { AddButton } from "../../app/AddButton.tsx";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useAccountRows } from "../../app/useAccountRows.ts";
import { useHashParams, useHashRoute } from "../../app/useHashRoute.ts";
import { icons } from "../../components/icons.ts";
import { LoadingTable } from "../../components/loadingRows.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AccountDetails } from "./AccountDetails.tsx";
import { useHeldDraft } from "./AccountFields.tsx";
import { AccountTable, columnsOf } from "./AccountTable.tsx";
import {
  accountsHref,
  asPicked,
  matches,
  pickHashes,
  pruneSelection,
  unpick,
  type Picked,
} from "./rows.ts";
import { SelectionBar } from "./SelectionBar.tsx";
import { useNow } from "./useNow.ts";
import { useWrites } from "./writes.tsx";

/** What the page reads and keeps; the search and the open account are in the hash. */
function useProviderAccounts(provider: string) {
  const [params, setParams] = useHashParams();
  const openId = useHashRoute().arg;
  const now = useNow(!!openId);
  const { credentials, quota, rows } = useAccountRows(now);
  const [picked, setPicked] = useState<Picked>(() => new Map());
  const writes = useWrites((accounts) => setPicked((p) => unpick(p, accounts)));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const present = pruneSelection(rows, selected);
  if (present !== selected) setSelected(present);
  // A batch names each document as it was when the account was selected, whatever a later poll shows.
  const hashes = pickHashes(picked, rows, present);
  if (hashes !== picked) setPicked(hashes);
  const query = params.q ?? "";
  const own = rows.filter((r) => r.provider === provider);
  const open = own.find((r) => r.id === openId);
  const held = useHeldDraft(open);
  const close = () => {
    location.hash = accountsHref(provider, query);
  };
  const onDeleted = (keys: string[]) => {
    setSelected((s) => new Set([...s].filter((k) => !keys.includes(k))));
    if (rows.some((r) => r.id === openId && keys.includes(r.key))) close();
  };
  return {
    ...{ credentials, quota, rows, own, writes, now, picked, selected, setSelected, openId },
    ...{ query, close, onDeleted },
    setQuery: (q: string) => setParams({ q: q || undefined }, "replace"),
    shown: own.filter((r) => matches(r, query)),
    ...{ open, held },
  };
}

type Page = ReturnType<typeof useProviderAccounts>;

/** The search, or in its place the actions on the selected accounts, at one height. */
function SearchRow({ page }: { page: Page }) {
  const { rows, own, picked, selected, setSelected, writes } = page;
  if (!own.length && !page.credentials.isPending) return null;
  return (
    <VStack justify="center" minHeight={layout.searchRow}>
      {selected.size > 0 ? (
        <SelectionBar rows={asPicked(rows, picked)} {...{ selected, setSelected, writes }} />
      ) : (
        <TextInput
          label={t("accounts.filters.search")}
          isLabelHidden
          placeholder={t("accounts.filters.search")}
          startIcon={icons.search}
          hasClear
          value={page.query}
          onChange={page.setQuery}
        />
      )}
    </VStack>
  );
}

function Body({ page }: { page: Page }) {
  const { credentials, own, shown } = page;
  const isNarrow = useMediaQuery(layout.phone);
  const table = { ...page, isNarrow };
  if (credentials.isPending)
    return (
      <LoadingTable
        label={t("app.read.loading", { what: t("accounts.page.what") })}
        columns={[
          { key: "selection", header: "", width: pixel(layout.columns.selection) },
          ...columnsOf(table),
        ]}
        lines={isNarrow ? 2 : 1}
      />
    );
  if (!credentials.data) return null;
  if (!own.length)
    return (
      <EmptyState
        icon={<Icon icon={icons.accounts} size="lg" />}
        title={t("accounts.empty.title")}
        headingLevel={roles.heading.section}
      />
    );
  if (!shown.length)
    return (
      <EmptyState
        icon={<Icon icon={icons.search} size="lg" />}
        title={t("accounts.empty.noMatch")}
        headingLevel={roles.heading.section}
      />
    );
  return <AccountTable {...table} />;
}

export function ProviderAccounts({
  provider,
  title,
  start,
  tabs,
}: {
  provider: string;
  title: string;
  start: ReactNode;
  tabs: ReactNode;
}) {
  const page = useProviderAccounts(provider);
  const connect = useConnectAccount();
  const { credentials, open, held, close } = page;
  return (
    <PageFrame
      title={title}
      start={start}
      actions={<AddButton label={t("accounts.page.add")} onClick={() => connect(provider)} />}
      toolbar={
        <VStack gap={roles.gap.card}>
          {tabs}
          <SearchRow page={page} />
        </VStack>
      }
      panel={
        open &&
        held && {
          label: t("accounts.panel.label", { name: open.name }),
          content: (
            <AccountDetails key={open.id} {...page} row={open} held={held} onClose={close} />
          ),
          onClose: close,
        }
      }
    >
      {credentials.isError && (
        <ReadError
          error={credentials.error}
          what={t("accounts.page.what")}
          retry={() => void credentials.refetch()}
        />
      )}
      <Body page={page} />
      {page.writes.dialog}
    </PageFrame>
  );
}
