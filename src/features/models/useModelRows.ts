import { label } from "../../lib/credentials.ts";
import { compatRows } from "./compat.ts";
import { coverage, hidingPatterns } from "./exclusions.ts";
import {
  channels,
  groupFilter,
  isChannel,
  matchesQuery,
  modelRows,
  ruleRows,
  type Channel,
  type ModelRow,
} from "./modelConfig.ts";
import type { ModelSettings } from "./useModelSettings.ts";
import { useServing } from "./useServing.ts";

/**
 * The rows of both views for the chosen provider and search; `provider` is a family or an
 * OpenAI-compatible group, which has models but no rules. Models wait for the config (their
 * aliases and exclusions come from it), for the catalogs of these families to answer and, a moment
 * at most, for what says which can be served, so rows never pop in; a family whose catalog cannot
 * be read is listed in `failed` and the others still show.
 */
export function useModelRows(settings: ModelSettings, provider: string | undefined, query: string) {
  const families: readonly Channel[] = !provider ? channels : isChannel(provider) ? [provider] : [];
  const { aliases, excluded } = settings;
  const config = settings.config.data;
  const serving = useServing(config, (channel) => aliases(channel) ?? []);
  const { catalogOf, credentials } = serving;
  const failed = families.filter((channel) => catalogOf(channel)?.isError);
  const isPending = serving.isPending || families.some((channel) => catalogOf(channel)?.isPending);
  // A few hundred rows at most: rebuilt each render, as cheap as comparing their inputs.
  const listed = compatRows(serving.entries, serving.isServed, serving.isPrefixForced);
  const groups = [...new Set(listed.map((row) => row.groupName ?? ""))];
  const chosen = listed.filter((row) => !provider || groupFilter(row.groupName ?? "") === provider);
  const models: ModelRow[] | undefined =
    config && !isPending
      ? [
          ...families.flatMap((channel) =>
            modelRows(
              channel,
              catalogOf(channel)?.data ?? [],
              aliases(channel) ?? [],
              hidingPatterns(config, channel),
            ).map((row) => ({
              ...row,
              isPartial: coverage(config, channel, row.id) === "some",
              servedBy: row.excludedBy ? settings.stillServing(row.id) : [],
              down: serving.downOf(channel, row.id),
            })),
          ),
          ...chosen,
        ].filter((row) => matchesQuery([row.id, row.name, ...row.aliases], query))
      : undefined;
  const rules = config
    ? families
        .flatMap((channel) => ruleRows(channel, aliases(channel) ?? [], excluded(channel) ?? []))
        .filter((row) => matchesQuery([row.pattern, row.alias], query))
    : undefined;

  return {
    models,
    /** The OpenAI-compatible groups that list models, for the provider filter. */
    groups,
    rules,
    credentials,
    failed,
    failedNames: failed.map(label).join(", "),
    failure: failed.map((channel) => catalogOf(channel)?.error).find(Boolean),
    retry: () => failed.forEach((channel) => void catalogOf(channel)?.refetch()),
  };
}
