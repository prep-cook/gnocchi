// Models: which models a client can ask for, and the aliases and exclusions that change that. Both
// tabs are one table in foldable groups under one search and provider filter.
import { useState, type RefObject } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useClipboard, useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import type { TableColumn } from "@astryxdesign/core/Table";
import { TextInput } from "@astryxdesign/core/TextInput";
import { AddButton } from "../../app/AddButton.tsx";
import { PageFrame } from "../../app/PageFrame.tsx";
import { icons } from "../../components/icons.ts";
import { NoMatch, ResultCount } from "../../components/Narrowed.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { GroupedTable } from "./GroupedTable.tsx";
import { modelColumns, useFocusBack, type ModelActions, type Shape } from "./modelColumns.tsx";
import {
  channels,
  groupFilter,
  inStepOrder,
  isChannel,
  ruleRows,
  upstreamName,
  type ModelRow,
  type RuleRow,
} from "./modelConfig.ts";
import { ModelDetails } from "./ModelDetails.tsx";
import { PriceDialog } from "./PriceDialog.tsx";
import { ownSourcesFirst } from "./prices.ts";
import { ruleColumns } from "./ruleColumns.tsx";
import { AliasDialog, ExcludeDialog, type DialogStart } from "./RuleDialog.tsx";
import { useModelRows } from "./useModelRows.ts";
import { useModelSettings, type ModelSettings } from "./useModelSettings.ts";
import { useModelView } from "./useModelView.ts";
import { useWidth } from "../../components/useWidth.ts";
import { useRowFocus } from "./useRowFocus.ts";
import { useRuleRemoval } from "./useRuleRemoval.tsx";
import { groupOf, stepName } from "./words.ts";

/** `stored` is called once the dialog's write is in, for a dialog a row's menu opened. */
type Dialog =
  | { kind: "alias" | "exclude"; start: DialogStart; stored?: () => void }
  | { kind: "price"; row: ModelRow };

type View = ReturnType<typeof useModelView>;
type Data = ReturnType<typeof useModelRows>;

/** Both tabs' rows in the order of their groups, and the groups that are folded. */
function useItems(data: Data) {
  // The groups that ask nothing of the operator start folded.
  const [folded, setFolded] = useState(
    () => new Set([stepName("excluded"), stepName("unlisted"), stepName("unconnected")]),
  );
  const onFold = (group: string) =>
    setFolded((now) => {
      const next = new Set(now);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  const models = data.models && inStepOrder(data.models).map((r) => ({ ...r, group: groupOf(r) }));
  const groups = { alias: t("models.group.aliases"), excluded: t("models.group.exclusions") };
  const rules =
    data.rules &&
    (["alias", "excluded"] as const).flatMap((kind) =>
      (data.rules ?? []).filter((r) => r.kind === kind).map((r) => ({ ...r, group: groups[kind] })),
    );
  return { models, rules, folded, onFold };
}

/** The data, the dialogs and what a row can do. */
function useModelPage() {
  const view = useModelView();
  const settings = useModelSettings();
  const data = useModelRows(settings, view.provider, view.query);
  const items = useItems(data);
  const [asked, setDialog] = useState<Dialog | null>(null);
  const start = (row?: ModelRow): DialogStart => ({
    channel: [row?.channel, view.provider].find(isChannel) ?? channels[0],
    model: row?.bareId ?? row?.id,
  });
  // The add form is in the address, so "Go to page" can open it from anywhere.
  const dialog: Dialog | null = asked ?? (view.isAdding ? { kind: "alias", start: start() } : null);
  const removal = useRuleRemoval(settings.busy, settings.removeRule, settings.holders);
  const rows: { key: string; group: string }[] =
    (view.tab === "rules" ? items.rules : items.models) ?? [];
  const { search, bind, mark } = useRowFocus(
    rows.filter((r) => !items.folded.has(r.group)),
    dialog !== null || removal.isOpen,
  );
  const { copy } = useClipboard({ announce: t("models.row.copied") });
  const remove = (key: string, rule: RuleRow) => {
    const stored = mark(key);
    void removal.ask(rule).then((isRemoved) => isRemoved && stored());
  };
  const actions: ModelActions = {
    canExclude: settings.canExclude,
    onOpen: (row) => view.setOpen(row.key),
    onCopy: (id) => void copy(id),
    onPrice: (row) => setDialog({ kind: "price", row }),
    onAlias: (row) => setDialog({ kind: "alias", start: start(row) }),
    onExclude: (row) => setDialog({ kind: "exclude", start: start(row), stored: mark(row.key) }),
    // Allowing again removes the pattern that hides the model.
    onAllow: (row) => {
      if (!isChannel(row.channel)) return;
      const [rule] = ruleRows(row.channel, [], [row.excludedBy ?? ""]);
      if (rule) remove(row.key, rule);
    },
  };
  const open =
    view.tab === "models" ? items.models?.find((r) => r.key === view.openKey) : undefined;
  return {
    view,
    settings,
    data,
    items,
    open,
    dialog,
    setDialog,
    start,
    removal,
    actions,
    removeRule: (rule: RuleRow) => remove(rule.key, rule),
    search,
    bind,
  };
}

type Page = ReturnType<typeof useModelPage>;

/** The tabs over the search and the provider filter. */
function Filters({
  view,
  groups,
  count,
  search,
}: {
  view: View;
  /** The rows the search and the filter leave; undefined while neither narrows the table. */
  count: number | undefined;
  /** The OpenAI-compatible groups that list models. */
  groups: string[];
  search: RefObject<HTMLInputElement | null>;
}) {
  const placeholder =
    view.tab === "rules" ? t("models.filter.searchRules") : t("models.filter.search");
  return (
    <VStack gap={4}>
      <TabList value={view.tab} onChange={view.setTab} hasDivider>
        <Tab
          value="models"
          label={t("models.tab.models")}
          icon={<Icon icon={icons.models} size="sm" />}
        />
        <Tab
          value="rules"
          label={t("models.tab.rules")}
          icon={<Icon icon={icons.alias} size="sm" />}
        />
      </TabList>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <TextInput
            ref={search}
            label={placeholder}
            isLabelHidden
            placeholder={placeholder}
            startIcon={icons.search}
            hasClear
            value={view.query}
            onChange={view.setQuery}
          />
        </StackItem>
        <Selector
          label={t("models.col.family")}
          isLabelHidden
          value={view.provider ?? "all"}
          onChange={view.setProvider}
          hasSearch
          options={[
            { value: "all", label: t("models.filter.allFamilies") },
            ...channels.map((id) => ({ value: id, label: label(id), icon: providerIcon(id) })),
            ...groups.map((name) => ({
              value: groupFilter(name),
              label: name,
              icon: providerIcon("openai-compatibility"),
            })),
          ]}
        />
        <ResultCount count={count} onClear={view.clear} />
      </HStack>
    </VStack>
  );
}

/** One tab's table, or what stands in place of its rows. */
function Listing<T extends Record<string, unknown> & { key: string; group: string }>({
  page,
  rows,
  columns,
  what,
  isTwoLines,
  empty,
  noMatch,
}: {
  page: Page;
  rows: T[] | undefined;
  columns: TableColumn<T>[];
  what: string;
  isTwoLines?: boolean;
  /** Undefined where no rows can also mean that they could not be read. */
  empty: string | undefined;
  noMatch: string;
}) {
  const { view, settings, items } = page;
  if (!rows && settings.config.isError) return null;
  const isNarrowed = !!(view.query || view.provider);
  const none = empty ? (
    <EmptyState
      icon={<Icon icon={icons.models} size="lg" />}
      title={empty}
      headingLevel={roles.heading.section}
    />
  ) : null;
  return (
    <GroupedTable
      rows={rows}
      columns={columns}
      folded={items.folded}
      onFold={items.onFold}
      loadingLabel={t("app.read.loading", { what })}
      empty={isNarrowed ? <NoMatch title={noMatch} onClear={view.clear} /> : none}
      isTwoLines={isTwoLines}
    />
  );
}

/** The rows, drawn as a phone's also where the side nav or the details leave them no more room. */
function Tables({ page }: { page: Page }) {
  const [ref, width] = useWidth();
  const isPhone = useMediaQuery(layout.phone);
  const limit = page.view.tab === "rules" ? layout.rulesNarrowBelow : layout.modelsNarrowBelow;
  const shape = { isNarrow: isPhone || (width > 0 && width < limit), isPhone, width };
  return (
    <VStack ref={ref}>
      <Rows page={page} shape={shape} />
    </VStack>
  );
}

function Rows({ page, shape }: { page: Page; shape: Shape }) {
  const { view, data, items, actions } = page;
  const { isNarrow } = shape;
  if (view.tab === "rules")
    return (
      <Listing
        page={page}
        rows={items.rules}
        columns={ruleColumns(isNarrow, page.removeRule, page.bind)}
        what={t("models.tab.rules")}
        isTwoLines={isNarrow}
        empty={t("models.empty.rules")}
        noMatch={t("models.empty.noRuleMatch")}
      />
    );
  return (
    <Listing
      page={page}
      rows={items.models}
      columns={modelColumns(shape, page.open?.key, actions, page.bind)}
      what={t("models.tab.models")}
      isTwoLines={isNarrow}
      empty={data.failed.length ? undefined : t("models.empty.catalog")}
      noMatch={t("models.empty.noMatch")}
    />
  );
}

/** A failed read of the config, the accounts, the prices or a provider's catalog, with Retry. */
function ReadErrors({ settings, data, view }: { settings: ModelSettings; data: Data; view: View }) {
  const isModels = view.tab === "models";
  return (
    <>
      {settings.config.isError && (
        <ReadError
          error={settings.config.error}
          what={t("models.read.config")}
          retry={() => void settings.config.refetch()}
        />
      )}
      {isModels && data.credentials.isError && (
        <ReadError
          error={data.credentials.error}
          what={t("models.read.accounts")}
          retry={() => void data.credentials.refetch()}
        />
      )}
      {isModels && data.failed.length > 0 && (
        <ReadError
          error={data.failure}
          what={t("models.read.catalog", { families: data.failedNames })}
          retry={data.retry}
        />
      )}
      {isModels && data.prices.isError && (
        <ReadError
          error={data.prices.error}
          what={t("models.read.prices")}
          retry={() => void data.prices.refetch()}
        />
      )}
    </>
  );
}

function Dialogs({ page }: { page: Page }) {
  const { dialog, settings, setDialog, view } = page;
  const onClose = () => {
    setDialog(null);
    if (view.isAdding) view.setAdding(false);
  };
  if (dialog?.kind === "price") {
    // The row as it is now: its prices can arrive while the dialog is open.
    const row = page.data.models?.find(({ key }) => key === dialog.row.key);
    return (
      <PriceDialog
        model={upstreamName(dialog.row)}
        stored={settings.prices}
        prices={ownSourcesFirst(page.data.prices.data?.models ?? [], row)}
        busy={settings.busy}
        save={settings.savePrice}
        remove={settings.removePrice}
        onClose={onClose}
      />
    );
  }
  if (dialog?.kind === "alias")
    return (
      <AliasDialog
        start={dialog.start}
        usable={settings.usable}
        isLoadingAccounts={settings.isLoadingAccounts}
        aliasesOf={(channel) => settings.aliases(channel) ?? []}
        busy={settings.busy}
        add={settings.addAlias}
        onClose={onClose}
      />
    );
  if (dialog?.kind === "exclude")
    return (
      <ExcludeDialog
        start={dialog.start}
        canExclude={settings.canExclude}
        isExcluded={settings.isExcluded}
        busy={settings.busy}
        exclude={async (channel, patterns) => {
          const isStored = await settings.exclude(channel, patterns);
          if (isStored) dialog.stored?.();
          return isStored;
        }}
        onClose={onClose}
      />
    );
  return null;
}

export default function Models() {
  const page = useModelPage();
  const { view, settings, data, open, setDialog, start } = page;
  useFocusBack(open?.key);
  const rows = view.tab === "rules" ? page.items.rules : page.items.models;
  const count = view.query || view.provider ? rows?.length : undefined;
  const close = () => view.setOpen(undefined);
  return (
    <PageFrame
      title={t("models.page.title")}
      secondary={[
        {
          label: t("models.page.exclude"),
          icon: icons.off,
          onClick: () => setDialog({ kind: "exclude", start: start() }),
        },
      ]}
      actions={<AddButton label={t("models.page.add")} onClick={() => view.setAdding(true)} />}
      toolbar={
        <Filters
          view={view}
          groups={view.tab === "rules" ? [] : data.groups}
          count={count}
          search={page.search}
        />
      }
      panel={
        open && {
          label: t("models.panel.label", { model: open.id }),
          content: (
            <ModelDetails
              row={open}
              onPrice={() => page.actions.onPrice(open)}
              onAlias={() => page.actions.onAlias(open)}
              onClose={close}
            />
          ),
          onClose: close,
        }
      }
    >
      <ReadErrors settings={settings} data={data} view={view} />
      <Tables page={page} />
      <Dialogs page={page} />
      {page.removal.dialog}
    </PageFrame>
  );
}
