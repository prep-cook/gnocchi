// Provider keys' filter row and list body: the search and the family and status Selectors in one
// row, the search above them on a phone; then the list, its skeleton, or why it is empty.
import { icons } from "../../components/icons.ts";
import type { ReactNode } from "react";
import { Icon } from "@astryxdesign/core/Icon";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import { CountedSelector } from "../../components/CountedSelector.tsx";
import { familyName, isFamily } from "../../components/keyFamilies.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { showOf, shows } from "../../lib/providerGroups.ts";
import { countBy, inScope, isShow } from "./list.ts";
import type { Page } from "./ProviderKeys.tsx";
import { ProviderTable, ProviderTableSkeleton } from "./ProviderTable.tsx";
import { showWord } from "./words.ts";

/** The family and status Selectors, each option with how many groups it keeps. */
function FilterSelectors({ page }: { page: Page }) {
  const { entries = [], filters, setFilters } = page;
  const familyCounts = countBy(entries, (e) => e.family);
  // Each status as it would narrow the current family and search.
  const statusCounts = countBy(
    inScope(entries, { provider: filters.provider, show: "", search: filters.search }),
    showOf,
  );
  return (
    <>
      <CountedSelector
        label={t("app.list.family")}
        allLabel={t("app.list.allFamilies")}
        value={filters.provider}
        onChange={(p) => setFilters({ provider: isFamily(p) ? p : "" })}
        options={[...familyCounts].map(([f, count]) => ({
          value: f,
          label: familyName(f),
          icon: providerIcon(f),
          count,
        }))}
      />
      <CountedSelector
        label={t("app.list.status")}
        allLabel={t("app.list.anyStatus")}
        value={filters.show}
        onChange={(s) => setFilters({ show: isShow(s) ? s : "" })}
        options={shows.map((s) => ({
          value: s,
          label: showWord(s),
          count: statusCounts.get(s) ?? 0,
        }))}
      />
    </>
  );
}

/** The search and the Selectors; on a phone the search takes a line of its own. */
export function FilterRow({ page }: { page: Page }) {
  const { filters, setFilters } = page;
  const isStacked = page.shape === "stacked";
  const search = (
    <TextInput
      type="search"
      startIcon={<Icon icon={icons.search} size="sm" />}
      label={t("providers.filters.search")}
      isLabelHidden
      placeholder={t("providers.filters.searchHint")}
      value={filters.search}
      onChange={(value) => setFilters({ search: value })}
      hasClear
    />
  );
  return (
    <VStack gap={3}>
      {isStacked && search}
      <HStack gap={isStacked ? 2 : 3} vAlign="center" wrap="wrap">
        {!isStacked && search}
        <FilterSelectors page={page} />
      </HStack>
    </VStack>
  );
}

/** No group matches the filters, and the way back to rows. */
function NoMatch({ setFilters }: Pick<Page, "setFilters">) {
  return (
    <EmptyState
      icon={<Icon icon={icons.search} size="lg" />}
      title={t("providers.empty.noMatch")}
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

/** The list, its skeleton, or why it is empty. */
export function ProviderList({ page, addMenu }: { page: Page; addMenu: ReactNode }) {
  const { entries, list } = page;
  if (page.isPending) return <ProviderTableSkeleton shape={page.shape} />;
  if (!entries) return null;
  if (!entries.length)
    return (
      <EmptyState
        icon={<Icon icon={icons.providerKeys} size="lg" />}
        title={t("providers.empty.title")}
        headingLevel={roles.heading.section}
        actions={addMenu}
      />
    );
  if (!list.items.length) return <NoMatch setFilters={page.setFilters} />;
  return (
    <VStack gap={0} {...list.listProps}>
      <ProviderTable
        items={list.items}
        onFold={list.onFold}
        openId={page.openId}
        onToggle={page.onOpen}
        actions={page.actions}
        shape={page.shape}
      />
    </VStack>
  );
}
