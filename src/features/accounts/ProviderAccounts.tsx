// The accounts of one provider: one table, whose rows open their details.
import { useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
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
import { stepState } from "../../components/stepState.ts";
import { accountsHref, type ListView } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { AccountDetails } from "./AccountDetails.tsx";
import { useHeldDraft } from "./AccountFields.tsx";
import { AccountTable, columnsOf } from "./AccountTable.tsx";
import {
  asPicked,
  isIn,
  matches,
  pickHashes,
  pruneSelection,
  stateFilterOf,
  stateFilters,
  unpick,
  type Picked,
} from "./rows.ts";
import { SelectionBar } from "./SelectionBar.tsx";
import { useNow } from "./useNow.ts";
import { useWrites } from "./writes.tsx";

// Measured on the row, which the details beside the page make narrower. Below this width the search
// and the selection's actions do not fit side by side.
const NARROW = "@container accounts-toolbar (max-width: 48rem)";

const styles = stylex.create({
  toolbar: { containerType: "inline-size", containerName: "accounts-toolbar" },
  yields: { display: { default: null, [NARROW]: "none" } },
  selection: { flexGrow: { default: 0, [NARROW]: 1 }, flexShrink: 1, minWidth: 0 },
});

const go = (href: string) => {
  location.hash = href;
};

/**
 * What the page reads and keeps; the search, the filter, the sort and the open account are in the
 * hash.
 */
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
  const state = stateFilterOf(params.state);
  const view = { q: params.q ?? "", state, sort: params.sort };
  const own = rows.filter((r) => r.provider === provider);
  const open = own.find((r) => r.id === openId);
  const held = useHeldDraft(open);
  const close = () => {
    go(accountsHref(provider, view));
  };
  const onDeleted = (keys: string[]) => {
    setSelected((s) => new Set([...s].filter((k) => !keys.includes(k))));
    if (rows.some((r) => r.id === openId && keys.includes(r.key))) close();
  };
  return {
    ...{ credentials, quota, rows, own, writes, now, picked, selected, setSelected, openId },
    ...{ view, close, onDeleted },
    setView: (changes: ListView) => setParams(changes, "replace"),
    shown: own.filter((r) => isIn(r, state) && matches(r, view.q)),
    ...{ open, held },
  };
}

type Page = ReturnType<typeof useProviderAccounts>;

const stateNames: Record<(typeof stateFilters)[number], () => string> = {
  act: () => t("app.nav.attention"),
  wait: () => t("accounts.filters.waiting"),
  serving: () => t("accounts.state.ready"),
  off: () => t("accounts.state.disabled"),
};

function Filters({ page: { view, setView } }: { page: Page }) {
  return (
    <HStack gap={2} vAlign="center">
      <StackItem size="fill">
        <TextInput
          label={t("accounts.filters.search")}
          isLabelHidden
          placeholder={t("accounts.filters.search")}
          startIcon={icons.search}
          hasClear
          value={view.q}
          onChange={(q) => setView({ q })}
        />
      </StackItem>
      <Selector
        label={t("accounts.columns.status")}
        isLabelHidden
        value={view.state || "all"}
        onChange={(value) => setView({ state: stateFilterOf(value) })}
        options={[
          { value: "all", label: t("accounts.filters.allStates") },
          ...stateFilters.map((id) => ({
            value: id,
            label: stateNames[id](),
            icon: icons[stepState[id]],
          })),
        ]}
      />
    </HStack>
  );
}

/**
 * The search and the filter, and beside them the actions on the selected accounts, so a selection
 * can be gathered over several searches. A narrow row has room for the actions alone.
 */
function Toolbar({ page }: { page: Page }) {
  const { rows, own, shown, picked, selected, setSelected, writes } = page;
  if (!own.length && !page.credentials.isPending) return null;
  const isSelecting = selected.size > 0;
  return (
    <VStack justify="center" minHeight={layout.toolbarRow} xstyle={styles.toolbar}>
      <HStack gap={2} vAlign="center">
        <StackItem size="fill" xstyle={isSelecting ? styles.yields : undefined}>
          <Filters page={page} />
        </StackItem>
        {isSelecting && (
          <StackItem size="static" xstyle={styles.selection}>
            <SelectionBar
              rows={asPicked(rows, picked)}
              {...{ shown, selected, setSelected, writes }}
            />
          </StackItem>
        )}
      </HStack>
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
        actions={
          <Button
            label={t("accounts.empty.clear")}
            onClick={() => page.setView({ q: "", state: "" })}
          />
        }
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
          <Toolbar page={page} />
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
