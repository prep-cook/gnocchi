import { queryOptions, useQueries } from "@tanstack/react-query";
import { listModelDefinitions } from "../../lib/api/routing.ts";

/** One provider's models: a family's static catalog, or what another provider's accounts serve. */
export const catalogQuery = (channel: string) =>
  queryOptions({
    queryKey: ["models", "catalog", channel] as const,
    queryFn: async ({ signal }) => (await listModelDefinitions(channel, signal)).models ?? [],
  });

/** Each provider's models, one request per provider, read on first use. */
export const useCatalogs = (families: readonly string[]) =>
  useQueries({ queries: families.map(catalogQuery) });
