// The header's tabs for the three records, and the search and filter of the open one.
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { TextInput } from "@astryxdesign/core/TextInput";
import { icons } from "../../components/icons.ts";
import { ResultCount } from "../../components/Narrowed.tsx";
import { t } from "../../lib/i18n.ts";
import { logTabs, type LogTab } from "../../lib/logsHref.ts";
import { layout } from "../../themes/site/layout.ts";

export const isTab = (value: string | undefined): value is LogTab =>
  logTabs.includes(value as LogTab);

const TABS: Record<
  LogTab,
  {
    label: () => string;
    icon: typeof icons.live;
    search: () => string;
    /** The filter's values and words; the first shows everything. */
    filter: readonly (readonly [value: string, label: () => string])[];
  }
> = {
  live: {
    label: () => t("logs.tabs.live"),
    icon: icons.live,
    search: () => t("logs.search.live"),
    filter: [
      ["all", () => t("logs.filter.allRequests")],
      ["failed", () => t("logs.filter.failed")],
    ],
  },
  app: {
    label: () => t("logs.tabs.app"),
    icon: icons.logs,
    search: () => t("logs.search.app"),
    filter: [
      ["all", () => t("logs.filter.allLevels")],
      ["warn", () => t("logs.filter.warn")],
      ["error", () => t("logs.filter.error")],
    ],
  },
  errors: {
    label: () => t("logs.tabs.errors"),
    icon: icons.failed,
    search: () => t("logs.search.errors"),
    filter: [],
  },
};

export function Filters({
  tab,
  onTab,
  term,
  onTerm,
  filter,
  onFilter,
  count,
  onClear,
  source,
}: {
  tab: LogTab;
  onTab: (tab: LogTab) => void;
  term: string;
  onTerm: (term: string) => void;
  filter: string;
  onFilter: (filter: string) => void;
  /** The rows the search and the filter leave; undefined while neither narrows the list. */
  count: number | undefined;
  onClear: () => void;
  /** The key group the address asks for: one more choice, which only a link brings. */
  source?: { value: string; label: string };
}) {
  const isPhone = useMediaQuery(layout.phone);
  const at = TABS[tab];
  return (
    <VStack gap={4}>
      <TabList value={tab} onChange={(next) => isTab(next) && onTab(next)} hasDivider>
        {logTabs.map((id) => (
          <Tab
            key={id}
            value={id}
            label={TABS[id].label()}
            icon={isPhone ? undefined : <Icon icon={TABS[id].icon} size="sm" />}
          />
        ))}
      </TabList>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <TextInput
            type="search"
            label={at.search()}
            isLabelHidden
            placeholder={at.search()}
            startIcon={icons.search}
            hasClear
            value={term}
            onChange={onTerm}
          />
        </StackItem>
        {at.filter.length > 0 && (
          <Selector
            label={t("logs.filter.label")}
            isLabelHidden
            value={filter}
            onChange={onFilter}
            options={[
              ...at.filter.map(([value, label]) => ({ value, label: label() })),
              ...(source ? [source] : []),
            ]}
          />
        )}
        <ResultCount count={count} onClear={onClear} />
      </HStack>
    </VStack>
  );
}
