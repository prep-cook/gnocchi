// The search over the list, and the filters in the order of what they narrow: the card, the type
// and the state.
import { memo } from "react";
import * as stylex from "@stylexjs/stylex";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import type { IconProps } from "@astryxdesign/core/Icon";
import { HStack, StackItem } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { usePreferences } from "../../app/preferences.ts";
import { icons } from "../../components/icons.ts";
import { providerName } from "../../components/keyFamilies.ts";
import { ResultCount } from "../../components/Narrowed.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { stepState } from "../../components/stepState.ts";
import type { ListView } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { typeFilters, type TypeFilter } from "./list.ts";
import { stateFilters, type StateFilter } from "./rows.ts";

const typeNames: Record<TypeFilter, () => string> = {
  account: () => t("accounts.columns.account"),
  key: () => t("accounts.type.key"),
};
const typeIcons = { account: icons.account, key: icons.keys };

const stateNames: Record<StateFilter, () => string> = {
  act: () => t("app.nav.attention"),
  wait: () => t("accounts.filters.waiting"),
  serving: () => t("accounts.state.ready"),
  off: () => t("accounts.state.disabled"),
};

const styles = stylex.create({ search: { flexGrow: 1 } });

// Selector holds no empty value, so a filter that is not used has a value of its own, which no
// provider has as its name.
const ALL = " ";

function Choice({
  label,
  all,
  value,
  options,
  hasSearch,
  onChange,
}: {
  label: string;
  /** What it says while it narrows nothing. */
  all: string;
  value: string;
  options: { value: string; label: string; icon: IconProps["icon"] }[];
  hasSearch?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Selector
      label={label}
      isLabelHidden
      value={value || ALL}
      hasSearch={hasSearch}
      onChange={(next) => onChange(next === ALL ? "" : next)}
      options={[{ value: ALL, label: all }, ...options]}
    />
  );
}

/** Drawn again only where the filters change: its lists are long to build. */
export const Filters = memo(function Filters({
  view,
  setView,
  providers,
  count,
  onClear,
}: {
  view: Required<Omit<ListView, "open">>;
  setView: (changes: ListView) => void;
  /** The providers that have a card. */
  providers: string[];
  count: number | undefined;
  onClear: () => void;
}) {
  const isPhone = useMediaQuery(layout.phone);
  // Heard here, as its properties do not change with the language.
  usePreferences();
  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
      {/* On a phone the search has a line of its own over the filters. */}
      <HStack width={isPhone ? "100%" : undefined} xstyle={styles.search}>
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
      </HStack>
      <Choice
        label={t("accounts.filters.provider")}
        all={t("accounts.filters.allProviders")}
        value={view.provider}
        hasSearch
        options={providers.map((id) => ({
          value: id,
          label: providerName(id),
          icon: providerIcon(id),
        }))}
        onChange={(provider) => setView({ provider })}
      />
      <Choice
        label={t("accounts.columns.type")}
        all={t("accounts.filters.allTypes")}
        value={view.type}
        options={typeFilters.map((id) => ({
          value: id,
          label: typeNames[id](),
          icon: typeIcons[id],
        }))}
        onChange={(type) => setView({ type })}
      />
      <Choice
        label={t("accounts.columns.status")}
        all={t("accounts.filters.allStates")}
        value={view.state}
        options={stateFilters.map((id) => ({
          value: id,
          label: stateNames[id](),
          icon: icons[stepState[id]],
        }))}
        onChange={(state) => setView({ state })}
      />
      <ResultCount count={count} onClear={onClear} />
    </HStack>
  );
});
