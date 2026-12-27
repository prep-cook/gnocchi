import { useConfig } from "../../app/serverQueries.ts";
import { readAliases } from "./modelConfig.ts";
import { servedList } from "./serving.ts";
import { useServing } from "./useServing.ts";

/**
 * The names a client can ask for, of the catalogs read so far: one that is not read, or cannot be,
 * holds no other back.
 */
export function useServedModelNames() {
  const config = useConfig().data;
  const { sources } = useServing(config, (channel) => (config ? readAliases(config, channel) : []));
  const idsOf = (provider: string) => sources.idsOf(provider) ?? [];
  return servedList({ ...sources, idsOf }) ?? [];
}
