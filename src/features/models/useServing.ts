import { useMemo } from "react";
import { useAccountRows } from "../../app/useAccountRows.ts";
import { useApiKeyUsage, useCredentials } from "../../app/serverQueries.ts";
import { useWaitedLong } from "../../components/useWaitedLong.ts";
import { t } from "../../lib/i18n.ts";
import type { Config } from "../../lib/api/config.ts";
import { entriesOf } from "../../lib/providerGroups.ts";
import { channels, type Alias, type Channel } from "./modelConfig.ts";
import { useCatalogs } from "./queries.ts";
import { downModels, otherProviders, servedNames, wholeCatalogs } from "./serving.ts";

/** Nothing is known to be down. */
const nothing: ReturnType<typeof downModels> = () => undefined;

/**
 * The catalogs, and which of their models nothing can serve now, from the same reads as Overview.
 * `isPending` for a moment at most, until the reads that say so have ended, so that normally no row
 * changes its group when a later one arrives. The catalog of a provider that cannot serve is not one
 * of them. While the accounts are unread no model is called down.
 */
export function useServing(config: Config | undefined, aliasesOf: (channel: Channel) => Alias[]) {
  const now = useCredentials({ poll: true }).dataUpdatedAt;
  const { credentials, rows } = useAccountRows(now);
  const usage = useApiKeyUsage({ poll: true });
  const others = useMemo(() => otherProviders(rows), [rows]);
  const providers: string[] = [...channels, ...others];
  const catalogs = useCatalogs(providers);
  const catalogOf = (provider: string) => catalogs[providers.indexOf(provider)];
  const unnamed = (n: number) => t("providers.group.unnamed", { n });
  const entries = config
    ? entriesOf(config, usage.data, unnamed).flatMap(([, groups]) => groups)
    : [];
  const hasWaited = useWaitedLong();
  const isRead =
    credentials.isFetched &&
    usage.isFetched &&
    !wholeCatalogs(rows, entries).some((provider) => catalogOf(provider)?.isPending);
  const isKnown = !!config && !!credentials.data;
  const routing = config?.routing as { "force-model-prefix"?: boolean } | undefined;
  const isPrefixForced = !!routing?.["force-model-prefix"];
  const sources = {
    accounts: rows,
    entries,
    idsOf: (provider: string) => catalogOf(provider)?.data?.map((model) => model.id),
    aliasesOf,
    isPrefixForced,
  };
  return {
    credentials,
    catalogOf,
    sources,
    entries,
    isPrefixForced,
    isPending: !isRead && !hasWaited,
    downOf: isKnown ? downModels(sources) : nothing,
    isServed: isKnown ? servedNames(sources) : undefined,
  };
}
