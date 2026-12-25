// The search and the state filter over the list.
import { HStack, StackItem } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { icons } from "../../components/icons.ts";
import { ResultCount } from "../../components/Narrowed.tsx";
import { stepState } from "../../components/stepState.ts";
import { t } from "../../lib/i18n.ts";
import { stateFilterOf, stateFilters, type StateFilter } from "./rows.ts";

const stateNames: Record<StateFilter, () => string> = {
  act: () => t("app.nav.attention"),
  wait: () => t("accounts.filters.waiting"),
  serving: () => t("accounts.state.ready"),
  off: () => t("accounts.state.disabled"),
};

export function Filters({
  view,
  setView,
  count,
  onClear,
}: {
  view: { q: string; state: StateFilter | "" };
  setView: (changes: { q?: string; state?: string }) => void;
  count: number | undefined;
  onClear: () => void;
}) {
  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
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
      <ResultCount count={count} onClear={onClear} />
    </HStack>
  );
}
