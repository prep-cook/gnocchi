// Provider keys, on the Accounts frame (table-inbox): every key group, grouped by what it asks of
// the operator (lib/triage.ts), so those that need a person come first. Both pages list upstream
// credentials, so they share one design. The header holds the h1, the jump to Settings and the Add
// menu, the one primary action; the filter row holds the search and the family and status
// Selectors, as on Accounts; a group opens in the detail panel (a bottom sheet on phones).
// Deviations from the template, each with its reason:
// - No views, and the filters are Selectors, for the reasons Accounts.tsx gives.
// - The Add button is a menu of families: a group is stored under its family, so the family comes
//   first.
// - No selection and no batch band: a write replaces one family's list (`useGroupWrites.ts`), so
//   a batch over several families would be several unrelated writes.
// - The detail is the shared detail panel (`roles.detailPanel`), as on Accounts.
import { useCallback, useMemo } from "react";
import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Banner } from "@astryxdesign/core/Banner";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { icons } from "../../components/icons.ts";
import { PageFrame } from "../../app/PageFrame.tsx";
import { usePreferences } from "../../app/preferences.ts";
import { useApiKeyUsage, useConfig } from "../../app/serverQueries.ts";
import { useShortLabel } from "../../app/shortLabel.ts";
import { useAction } from "../../app/useAction.ts";
import { useHashParams } from "../../app/useHashRoute.ts";
import { familyName, isFamily } from "../../components/keyFamilies.ts";
import { useListShape, type ListShape } from "../../components/listShape.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { settingsAction } from "../../components/settingsAction.ts";
import { useFolded } from "../../components/useFolded.ts";
import { useHeldList } from "../../components/useHeldPlaces.ts";
import { useWaitedLong } from "../../components/useWaitedLong.ts";
import { ApiError } from "../../lib/api/client.ts";
import { t } from "../../lib/i18n.ts";
import { entriesOf, entryId, families, type Entry, type Family } from "../../lib/providerGroups.ts";
import type { KeyStep } from "../../lib/triage.ts";
import { roles } from "../../themes/site/roles.ts";
import { DeleteGroupDialog } from "./DeleteGroupDialog.tsx";
import { FilterRow, ProviderList } from "./FilterRow.tsx";
import { GroupPanel } from "./GroupPanel.tsx";
import { GroupDialog } from "./GroupDialog.tsx";
import { closedAdding, inScope, isShow, itemsOf, placesOf, type Filters } from "./list.ts";
import type { RowActions } from "./ProviderTable.tsx";
import { useGroupWrites } from "./useGroupWrites.ts";
import { layout } from "../../themes/site/layout.ts";

/** Every family's groups with their keys' traffic; undefined until the config is read. */
function useSections() {
  const config = useConfig();
  const usage = useApiKeyUsage({ poll: true });
  const { locale } = usePreferences();
  // The last report stands while a poll fails, as on Overview, whose failing keys link here.
  const report = usage.data;
  const sections = useMemo(
    () => config.data && entriesOf(config.data, report, (n) => t("providers.group.unnamed", { n })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- locale changes what t() returns
    [config.data, report, locale],
  );
  return { config, usage, sections };
}

/** The family menu; the families with groups first, then the ones with none. */
function AddMenu({
  configured,
  onPick,
  isDisabled,
}: {
  configured: ReadonlySet<Family>;
  onPick: (family: Family) => void;
  isDisabled: boolean;
}) {
  const item = (f: Family) => ({
    label: familyName(f),
    icon: providerIcon(f),
    onClick: () => onPick(f),
  });
  const unused = families.filter((f) => !configured.has(f));
  const shortLabel = useShortLabel();
  return (
    <DropdownMenu
      menuMaxHeight={layout.menuMaxHeight}
      button={{
        label: t("providers.page.add"),
        variant: roles.primaryAction.variant,
        icon: <Icon icon={icons.add} size="sm" />,
        isDisabled,
        ...shortLabel,
      }}
      alignment="end"
      items={[
        ...(configured.size
          ? [
              {
                type: "section" as const,
                title: t("providers.add.configured"),
                items: families.filter((f) => configured.has(f)).map(item),
              },
            ]
          : []),
        ...(unused.length
          ? [
              {
                type: "section" as const,
                title: t("providers.add.unconfigured"),
                items: unused.map(item),
              },
            ]
          : []),
      ]}
    />
  );
}

/** A failed usage read leaves the groups their last traffic, if any; a server lacking it is a fact. */
function UsageNotice({ usage }: { usage: ReturnType<typeof useSections>["usage"] }) {
  if (!usage.isError) return null;
  if (usage.error instanceof ApiError && usage.error.notImplemented)
    return <Banner status="info" title={t("providers.usage.unavailable")} />;
  return (
    <ReadError
      error={usage.error}
      what={t("providers.usage.what")}
      retry={() => void usage.refetch()}
    />
  );
}

/**
 * The filters, the open group and the family being added, kept in the hash
 * (`#accounts?view=providers&provider=codex&show=failing&q=&group=<family>:<id>`,
 * `add=<family>` so Connect can open the add form).
 */
function useHashState(entries: Entry[] | undefined) {
  const [params, setParams] = useHashParams();
  const filters: Filters = {
    provider: isFamily(params.provider) ? params.provider : "",
    show: isShow(params.show) ? params.show : "",
    search: params.q ?? "",
  };
  const setFilters = (f: Partial<Filters>) =>
    setParams(
      {
        ...("provider" in f ? { provider: f.provider || undefined } : {}),
        ...("show" in f ? { show: f.show || undefined } : {}),
        ...("search" in f ? { q: f.search || undefined } : {}),
      },
      "replace",
    );
  const openId = params.group ?? "";
  const open = entries?.find((e) => entryId(e) === openId);
  const go = useCallback(
    (entry: Entry | null) => setParams({ group: entry ? entryId(entry) : undefined }, "replace"),
    [setParams],
  );
  const onOpen = useCallback(
    (entry: Entry) => go(entryId(entry) === openId ? null : entry),
    [go, openId],
  );
  const adding = isFamily(params.add) ? params.add : null;
  const setAdding = (family: Family) => setParams({ add: family }, "replace");
  /** Closes the add form; an added group is shown whatever the filters were. */
  const closeAdding = (isAdded: boolean) => setParams(closedAdding(isAdded), "replace");
  return { filters, setFilters, open, openId, go, onOpen, adding, setAdding, closeAdding };
}

function Dialogs({
  adding,
  onClose,
  busy,
  writes,
  onEdited,
  onDeleted,
}: {
  adding: Family | null;
  onClose: (isAdded: boolean) => void;
  busy: boolean;
  writes: ReturnType<typeof useGroupWrites>;
  /** The edit form of this group has closed. */
  onEdited: (id: string) => void;
  onDeleted: () => void;
}) {
  const { editing } = writes;
  return (
    <>
      {adding && (
        <GroupDialog
          family={adding}
          busy={busy}
          save={async (change) => {
            const isAdded = await writes.add(adding, change({}));
            if (isAdded) onClose(true);
            return isAdded;
          }}
          onClose={() => onClose(false)}
        />
      )}
      {editing?.group && (
        <GroupDialog
          key={editing.id}
          family={editing.family}
          stored={editing.group}
          busy={busy}
          save={editing.save}
          onClose={() => {
            writes.closeEdit();
            onEdited(`${editing.family}:${editing.id}`);
          }}
        />
      )}
      <DeleteGroupDialog
        target={writes.deleting}
        busy={busy}
        onConfirm={() =>
          // Indexes shift after a delete, so the open group is closed rather than followed.
          void writes.confirmDelete().then((ok) => ok && onDeleted())
        }
        onClose={writes.cancelDelete}
      />
    </>
  );
}

const NONE: Entry[] = [];
const keyGroups = { attribute: "data-group", placesOf } as const;

/** The groups the filters leave, under their headers; the open and focused ones stay in place. */
function useList(entries: Entry[], { provider, show, search }: Filters, openId: string) {
  const { places, listProps } = useHeldList(keyGroups, entries, openId);
  const { folded, onFold } = useFolded<KeyStep>();
  const items = useMemo(
    () => itemsOf(inScope(entries, { provider, show, search }, places), places, folded),
    [entries, places, folded, provider, show, search],
  );
  return { items, onFold, listProps };
}

/** Everything the page reads and keeps, so the frame below only lays it out. */
function useProviderPage(listShape: ListShape, focusFirst: () => void) {
  const action = useAction("providers");
  const { config, usage, sections } = useSections();
  const entries = useMemo(() => sections?.flatMap(([, list]) => list), [sections]);
  const hash = useHashState(entries);
  const { openId, go } = hash;
  // The rows wait for the usage a moment, or they would be listed as unknown first and move when it
  // comes; a linked panel does not. `isFetched` stays true while a failed read is tried again.
  const hasWaited = useWaitedLong();
  const isPending = config.isPending || !(usage.isFetched || hasWaited);
  const list = useList((!isPending && entries) || NONE, hash.filters, openId);
  const byFamily = useMemo(() => new Map(sections ?? []), [sections]);
  const configured = useMemo(() => new Set(byFamily.keys()), [byFamily]);
  const writes = useGroupWrites(action, (f, i) => byFamily.get(f)?.[i]?.name ?? "", focusFirst);
  const actions: RowActions = {
    open: go,
    edit: ({ family, group }) => writes.press({ kind: "edit", family, id: group["@id"] }),
    isBusy: action.busy,
  };
  const { isMobile } = useAppShellMobile();
  const shape: ListShape = isMobile ? "stacked" : listShape;
  return {
    ...{ action, config, usage, entries, isPending, configured, writes, actions },
    ...{ list, isMobile, shape },
    ...hash,
  };
}

export type Page = ReturnType<typeof useProviderPage>;

export default function ProviderKeys() {
  const [listRef, listShape] = useListShape();
  const page = useProviderPage(listShape, () =>
    listRef.current?.querySelector<HTMLElement>("tbody tr[tabindex]")?.focus(),
  );
  const { config, usage, entries, open, go, writes, isMobile } = page;
  const addMenu = (
    <AddMenu configured={page.configured} onPick={page.setAdding} isDisabled={!entries} />
  );
  const panel = open && {
    label: t("providers.panel.label", { name: open.name }),
    content: (
      <GroupPanel
        key={entryId(open)}
        entry={open}
        busy={page.action.busy}
        toggling={writes.toggling === open.group["@id"]}
        onAction={writes.press}
        onClose={() => go(null)}
      />
    ),
    onClose: () => go(null),
  };
  // Drawn while the config loads too, so the rows land where the skeleton was.
  const band = (config.isPending || !!entries?.length) && <FilterRow page={page} />;
  // The row's own button may be gone once its form has done its work; the row takes the focus.
  const focusRow = (id: string) =>
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const row = `tr[data-group="${CSS.escape(id)}"]`;
      listRef.current?.querySelector<HTMLElement>(row)?.focus();
    });
  return (
    <PageFrame
      title={t("providers.page.title")}
      width="full"
      secondary={[settingsAction("api-keys")]}
      // The empty state carries Add itself, so the page keeps one primary action. Drawn, disabled,
      // while the config loads, so the header does not grow when it arrives.
      actions={(config.isPending || !!entries?.length) && addMenu}
      panel={panel}
      toolbar={!isMobile && band}
    >
      {config.isError && (
        <ReadError
          error={config.error}
          what={t("providers.page.what")}
          retry={() => void config.refetch()}
        />
      )}
      <UsageNotice usage={usage} />
      {isMobile && band}
      <VStack gap={0} ref={listRef}>
        <ProviderList page={page} addMenu={addMenu} />
      </VStack>
      <Dialogs
        adding={page.adding}
        onClose={page.closeAdding}
        busy={page.action.busy}
        writes={writes}
        onEdited={focusRow}
        onDeleted={() => go(null)}
      />
    </PageFrame>
  );
}
