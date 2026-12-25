// Accounts: every account, grouped by what it asks of the operator (lib/triage.ts), so those that
// need a person come first. From the table-inbox template: the header holds the h1 and Connect
// account as the one primary action, and the list indexes the detail, which opens beside it (a
// bottom sheet on phones). Deviations from the template, each with its reason:
// - No views: the groups say what a "needs attention" view said, and nothing is hidden.
// - The family and the status filters are one Selector each; a link's reason (`?show=<reason>`)
//   lands in the status Selector, whose first option clears it. The per-family and per-status
//   counts show only in the open menus.
// - The selection band replaces the toolbar in place, as the template swaps it for the tabs, so
//   ticking a box never moves the list under the pointer.
// - One action at a row's end, the step that moves the account on; the batch band and the detail
//   panel carry the rest.
// - The reading pane is the shared detail panel (`roles.detailPanel`, a BottomSheet on phones),
//   not the template's two-thirds pane: the list is what this page is for, the detail is short.
// - The list is virtualized (DESIGN.md "Pages"), as LogRows.tsx does it.
import { icons } from "../../components/icons.ts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useAccountRows } from "../../app/useAccountRows.ts";
import { useHashParams, useHashRoute } from "../../app/useHashRoute.ts";
import { MissingActions } from "../../components/MissingActions.tsx";
import { useListShape, type ListShape } from "../../components/listShape.ts";
import { ReadError } from "../../components/ReadError.tsx";
import { useHeldPlaces } from "../../components/useHeldPlaces.ts";
import { isShow, showOf, type Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import { byStep, type Step } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";
import { AccountPanel } from "./AccountPanel.tsx";
import { LoadingTable, type RowActions } from "./accountColumns.tsx";
import { AccountTable } from "./AccountTable.tsx";
import { BatchBar } from "./BatchBar.tsx";
import {
  asPicked,
  inScope,
  pickHashes,
  pruneSelection,
  unpick,
  type Filters,
  type Picked,
} from "./rows.ts";
import { Toolbar, UploadInput, useCheckAll } from "./Toolbar.tsx";
import { useWrites, type Writes } from "./writes.tsx";

const missing = () => [
  { route: routes.uploadCredentials, label: t("accounts.missing.upload") },
  { route: routes.refreshCredential, label: t("accounts.missing.refresh") },
  { route: routes.batchCredentials, label: t("accounts.missing.status") },
  { route: routes.updateCredential, label: t("accounts.missing.fields") },
  { route: routes.batchCredentials, label: t("accounts.missing.delete") },
  { route: routes.resetCooldown, label: t("accounts.missing.cooldown") },
  { route: routes.callProvider, label: t("accounts.missing.quota") },
];

/**
 * The page's one clock: row countdowns, the panel and the 2-minute quota wait read it. It ticks
 * every second while a panel is open, whose waits count seconds, and every 15 s otherwise, which
 * the rows' minutes need; a tick rebuilds all rows, so idle CPU stays within the baseline.
 */
function useNow(isFast: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), isFast ? 1000 : 15_000);
    return () => clearInterval(id);
  }, [isFast]);
  return now;
}

/**
 * The filters and the open row, kept in the hash (`#accounts/<id>?provider=codex&show=cooling&q=`).
 */
function useFilters() {
  const [params, setParams] = useHashParams();
  const { arg } = useHashRoute();
  const filters: Filters = {
    provider: params.provider ?? "",
    show: isShow(params.show) ? params.show : "",
    search: params.q ?? "",
  };
  const setFilters = (f: Partial<Filters>) => setParams(pick(f), "replace");
  const query = new URLSearchParams(params).toString();
  const go = useCallback(
    (id: string) => {
      location.hash = `#accounts${id ? `/${encodeURIComponent(id)}` : ""}${query ? `?${query}` : ""}`;
    },
    [query],
  );
  return { filters, setFilters, openId: arg, go };
}

/** Only the keys a change names, so setting one filter leaves the others. */
const pick = (f: Partial<Filters>) =>
  Object.fromEntries(
    Object.entries({
      provider: f.provider,
      show: f.show,
      q: f.search,
    })
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, v || undefined]),
  );

/** The accounts the filters leave, by group, and which groups are folded. */
function useGroups(rows: Row[], filters: Filters, openId: string) {
  const { places, focus, listProps } = useHeldPlaces(rows, openId);
  const { provider, show, search } = filters;
  const scope = useMemo(
    () =>
      inScope(
        rows,
        { provider, show, search },
        (r) => places.get(r.key)?.show ?? showOf(r),
        (r) => places.get(r.key)?.row ?? r,
      ),
    [rows, places, provider, show, search],
  );
  const groups = useMemo(() => byStep(scope, places), [scope, places]);
  const [folded, setFolded] = useState<ReadonlySet<Step>>(() => new Set());
  const onFold = useCallback(
    (step: Step) =>
      setFolded((now) => {
        const next = new Set(now);
        if (!next.delete(step)) next.add(step);
        return next;
      }),
    [],
  );
  return { scope, groups, folded, onFold, focus, listProps };
}

/** No account matches the filters, and the way back to rows. */
function NoMatch({ setFilters }: { setFilters: (changes: Partial<Filters>) => void }) {
  return (
    <EmptyState
      icon={<Icon icon={icons.search} size="lg" />}
      title={t("accounts.empty.noMatch")}
      headingLevel={roles.heading.section}
      actions={
        <Button
          label={t("app.list.clear")}
          onClick={() => setFilters({ provider: "", show: "", search: "" })}
        />
      }
    />
  );
}

function NoAccounts({ writes, connect }: { writes: Writes; connect: () => void }) {
  return (
    <EmptyState
      icon={<Icon icon={icons.accounts} size="lg" />}
      title={t("accounts.empty.title")}
      description={t("accounts.empty.description")}
      headingLevel={roles.heading.section}
      actions={
        <>
          <Button
            label={t("accounts.page.connect")}
            variant="primary"
            icon={<Icon icon={icons.add} />}
            onClick={connect}
          />
          <UploadInput writes={writes} />
        </>
      }
    />
  );
}

type Page = ReturnType<typeof useAccountsPage>;

/** Everything the page reads and keeps, so the frame below only lays it out. */
function useAccountsPage(listShape: ListShape) {
  const { filters, setFilters, openId, go } = useFilters();
  const now = useNow(!!openId);
  const { credentials, quota, rows } = useAccountRows(now);
  const [picked, setPicked] = useState<Picked>(() => new Map());
  const writes = useWrites((accounts) => setPicked((p) => unpick(p, accounts)));
  const connect = useConnectAccount();
  // Kept here, so it outlives the toolbar while the selection band is in its place.
  const check = useCheckAll(rows, quota);
  const grouped = useGroups(rows, filters, openId);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const present = pruneSelection(rows, selected);
  if (present !== selected) setSelected(present);
  // A batch names each document as it was when the account was selected, whatever a later poll shows.
  const hashes = pickHashes(picked, rows, present);
  if (hashes !== picked) setPicked(hashes);
  const open = rows.find((r) => r.id === openId);
  const { isMobile } = useAppShellMobile();
  const shape: ListShape = isMobile ? "stacked" : listShape;
  const onToggle = useCallback((r: Row) => go(r.id === openId ? "" : r.id), [go, openId]);
  const actions: RowActions = {
    connect,
    open: (r) => go(r.id),
    enable: (r) => writes.setStatus(rows, new Set([r.key]), false),
    isEnabling: (key) => writes.isBusy("enable", new Set([key])),
  };
  const onDeleted = (keys: string[]) => {
    setSelected((s) => new Set([...s].filter((k) => !keys.includes(k))));
    if (open && keys.includes(open.key)) go("");
  };
  return {
    ...{ filters, setFilters, openId, go, now, credentials, quota, rows, writes, connect },
    ...{ grouped, picked, selected, setSelected, open, isMobile, shape },
    ...{ actions, onToggle, onDeleted, check },
  };
}

/** The toolbar, or in its place the selection band while rows are ticked. */
function Band({ page }: { page: Page }) {
  const { rows, filters, setFilters, grouped, check, writes, selected, setSelected } = page;
  if (selected.size > 0)
    return (
      <BatchBar
        rows={asPicked(rows, page.picked)}
        shown={grouped.scope}
        tab={filters.provider}
        selected={selected}
        setSelected={setSelected}
        writes={writes}
      />
    );
  // Drawn while the list loads too, so the rows land where the skeleton was.
  if (!rows.length && !page.credentials.isPending) return null;
  return (
    <Toolbar
      {...{ rows, filters, setFilters, check, writes }}
      isStacked={page.shape === "stacked"}
    />
  );
}

/** The list, its skeleton, or why it is empty. */
function List({ page }: { page: Page }) {
  const { credentials, rows, grouped, setFilters, writes, connect } = page;
  if (credentials.isPending) return <LoadingTable shape={page.shape} />;
  if (!credentials.data) return null;
  if (!rows.length) return <NoAccounts writes={writes} connect={connect} />;
  const { listProps, ...groups } = grouped;
  if (!groups.scope.length) return <NoMatch setFilters={setFilters} />;
  return (
    <VStack gap={0} {...listProps}>
      <AccountTable
        {...groups}
        selected={page.selected}
        setSelected={page.setSelected}
        openId={page.openId}
        onToggle={page.onToggle}
        actions={page.actions}
        now={page.now}
        shape={page.shape}
      />
    </VStack>
  );
}

export default function Accounts() {
  const [listRef, listShape] = useListShape();
  const page = useAccountsPage(listShape);
  const { credentials, rows, open, go, isMobile } = page;
  const panel = open && {
    label: t("accounts.panel.label", { name: open.name }),
    content: (
      <AccountPanel
        key={open.id}
        row={open}
        rows={rows}
        quota={page.quota}
        writes={page.writes}
        now={page.now}
        onDeleted={page.onDeleted}
        onClose={() => go("")}
      />
    ),
    onClose: () => go(""),
  };
  return (
    <PageFrame
      title={t("accounts.page.title")}
      width="full"
      actions={
        // The empty state carries Connect itself, so the page keeps one primary action.
        (!credentials.data || rows.length > 0) && (
          <Button
            label={t("accounts.page.connect")}
            variant={roles.primaryAction.variant}
            onClick={page.connect}
            icon={<Icon icon={icons.add} size="sm" />}
          />
        )
      }
      panel={panel}
      toolbar={!isMobile && <Band page={page} />}
    >
      <MissingActions actions={missing()} />
      {credentials.isError && (
        <ReadError
          error={credentials.error}
          what={t("accounts.page.what")}
          retry={() => void credentials.refetch()}
        />
      )}
      {isMobile && <Band page={page} />}
      <VStack gap={0} ref={listRef}>
        <List page={page} />
      </VStack>
      {page.writes.dialog}
    </PageFrame>
  );
}
