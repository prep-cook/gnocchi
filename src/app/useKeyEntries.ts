// The provider key groups with their keys' traffic, for the provider cards, the provider's own page
// and what needs handling.
import { useMemo } from "react";
import { useWaitedLong } from "../components/useWaitedLong.ts";
import { t } from "../lib/i18n.ts";
import { entriesOf } from "../lib/providerGroups.ts";
import { usePreferences } from "./preferences.ts";
import { useApiKeyUsage, useConfig } from "./serverQueries.ts";

export function useKeyEntries() {
  const config = useConfig();
  const usage = useApiKeyUsage({ poll: true });
  const { locale } = usePreferences();
  // Without the traffic a group's state is unknown and would change a moment later, so the groups
  // wait for it a short time. A failed poll leaves the last report standing.
  const hasWaited = useWaitedLong();
  const report = usage.data;
  const entries = useMemo(
    () =>
      config.data &&
      entriesOf(config.data, report, (n) => t("providers.group.unnamed", { n })).flatMap(
        ([, list]) => list,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- locale changes what t() returns
    [config.data, report, locale],
  );
  return {
    config,
    usage,
    entries,
    isPending: config.isPending || !(usage.isFetched || hasWaited),
  };
}
