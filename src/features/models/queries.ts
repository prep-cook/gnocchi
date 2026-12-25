import { useQueries } from "@tanstack/react-query";
import { listModelDefinitions } from "../../lib/api/routing.ts";

const catalogKey = (channel: string) => ["models", "catalog", channel] as const;

/**
 * Each provider's models, one request per provider, read on first use: a family's static catalog,
 * or what the credentials of another provider serve.
 */
export const useCatalogs = (families: readonly string[]) =>
  useQueries({
    queries: families.map((channel) => ({
      queryKey: catalogKey(channel),
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        (await listModelDefinitions(channel, signal)).models ?? [],
    })),
  });
