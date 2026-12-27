import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useQuota } from "../../app/QuotaProvider.tsx";
import { apiKeyUsageQuery, configQuery, credentialsQuery } from "../../app/serverQueries.ts";
import { toRows } from "../../lib/accountRows.ts";
import { entriesOf } from "../../lib/providerGroups.ts";
import { readAliases } from "./modelConfig.ts";
import { catalogQuery } from "./queries.ts";
import { forcesPrefix, servedList, wholeCatalogs } from "./serving.ts";

/** One read that fails holds no other back. */
const orNothing = <T>(read: Promise<T>) => read.catch(() => undefined);

/**
 * What reads the names a client can ask for: nothing is read before it is called, and what the page
 * has read already is taken as it is.
 */
export function useServedModelNames() {
  const client = useQueryClient();
  // The two functions stay the same over every reading: a new reader would close the field's list.
  const { limits, hasSource } = useQuota();
  return useCallback(async () => {
    const [config, credentials, usage] = await Promise.all([
      orNothing(client.ensureQueryData(configQuery)),
      orNothing(client.ensureQueryData(credentialsQuery)),
      orNothing(client.ensureQueryData(apiKeyUsageQuery)),
    ]);
    const quota = { limits, hasSource };
    const accounts = toRows(credentials?.credentials ?? [], quota, Date.now());
    const entries = config ? entriesOf(config, usage, String).flatMap(([, groups]) => groups) : [];
    const catalogs = new Map(
      await Promise.all(
        wholeCatalogs(accounts, entries).map(async (provider) => {
          const models = await orNothing(client.ensureQueryData(catalogQuery(provider)));
          return [provider, models?.map((model) => model.id) ?? []] as const;
        }),
      ),
    );
    const names = servedList({
      accounts,
      entries,
      idsOf: (provider) => catalogs.get(provider),
      aliasesOf: (channel) => (config ? readAliases(config, channel) : []),
      isPrefixForced: forcesPrefix(config),
    });
    return names ?? [];
  }, [client, limits, hasSource]);
}
