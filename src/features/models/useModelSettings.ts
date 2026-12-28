import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  keptDraft,
  serverKeys,
  useConfig,
  useConfigChanges,
  useConfigWrite,
  useCredentials,
} from "../../app/serverQueries.ts";
import { familyName } from "../../components/keyFamilies.ts";
import { failureNotice, useAction } from "../../app/useAction.ts";
import { ApiError } from "../../lib/api/client.ts";
import { ConfigChangedError, type Config } from "../../lib/api/config.ts";
import { removeConfirmed } from "../../lib/api/configRemoval.ts";
import { equal } from "../../lib/compare.ts";
import { absent } from "../../lib/configPath.ts";
import { list, t } from "../../lib/i18n.ts";
import {
  ownPrices,
  priceChange,
  withoutPrice,
  withPrice,
  type PriceEntry,
} from "../../lib/ownPrices.ts";
import { entriesOf, type Entry } from "../../lib/providerGroups.ts";
import {
  canExclude,
  excludedPatterns,
  exclusionChanges,
  exclusionPath,
  holders,
  isExcluded,
  refusedPart,
  skippedKeys,
  stillServing,
} from "./exclusions.ts";
import {
  configPath,
  readAliases,
  readList,
  signedIn,
  type Alias,
  type Channel,
  type RuleRow,
} from "./modelConfig.ts";

/** A refused exclusion as the part that failed; the write is atomic, so nothing else was stored. */
function namedPart(error: unknown) {
  let path = "";
  if (error instanceof ConfigChangedError) path = error.path;
  else if (error instanceof ApiError) path = error.pointer?.replace(/^\//, "") ?? "";
  const refused = refusedPart(path);
  const why = failureNotice(error)?.message;
  if (!refused || why === undefined) return error;
  const part =
    refused === "accounts"
      ? t("models.exclude.partAccounts")
      : t("models.exclude.partKeys", { family: familyName(refused) });
  return new Error(
    error instanceof ConfigChangedError
      ? t("models.exclude.partChanged", { part })
      : t("models.exclude.partFailed", { part, why }),
    { cause: error },
  );
}

/** A key of a group, by its place in it, as a notice names it. */
const keyName = (name: string, n: number) => t("models.remove.holderKey", { name, n });

/** What the toast says of a saved exclusion: also who serves the model yet, and keys left out. */
function excludedNotice(entries: Entry[], channel: Channel, patterns: string[]) {
  const model = list(patterns);
  const each = (named: (pattern: string) => string[]) => [...new Set(patterns.flatMap(named))];
  const groups = each((pattern) => stillServing(entries, pattern));
  const said = groups.length
    ? t("models.exclude.addedPartly", { model, groups: list(groups) })
    : t("models.exclude.added", { model });
  const off = each((pattern) =>
    skippedKeys(entries, channel, pattern).map(({ name, key }) => keyName(name, key)),
  );
  return off.length ? t("models.exclude.offKeys", { done: said, keys: list(off) }) : said;
}

/**
 * The writes of the operator's own prices over `shown`, the entries that the form was opened on.
 * Each resolves with undefined once it is stored or where nothing would change, else with the
 * entries that the next try is written over: the server's now where they had changed, which refused
 * this one.
 */
function priceWrites(apply: ReturnType<typeof useConfigChanges>, client: QueryClient) {
  const store = async (
    shown: readonly PriceEntry[],
    next: readonly PriceEntry[],
    done: string,
  ): Promise<readonly PriceEntry[] | undefined> => {
    if (equal(next, shown)) return undefined;
    let isRefused = false;
    const reworded = (error: unknown) => {
      isRefused = error instanceof ConfigChangedError;
      return keptDraft(error);
    };
    if (await apply(() => [priceChange(shown, next)], done, reworded, true)) return undefined;
    // The config was read again before the write settled.
    return isRefused ? ownPrices(client.getQueryData<Config>(serverKeys.config)) : shown;
  };
  return {
    savePrice: (shown: readonly PriceEntry[], entry: PriceEntry, from: string) =>
      store(shown, withPrice(shown, entry, from), t("models.price.saved", { model: entry.match })),
    removePrice: (shown: readonly PriceEntry[], match: string) =>
      store(shown, withoutPrice(shown, match), t("models.price.removed", { model: match })),
  };
}

/** The stored aliases without the row's; entries that the page leaves out stay. */
function withoutAlias(config: Config, { channel, index, confirmed }: RuleRow, path: string) {
  const stored = readList<Alias>(config, "model-alias", channel);
  const at = stored.indexOf(readAliases(config, channel)[index]);
  return removeConfirmed(stored, at, confirmed, path);
}

/** Each family's aliases and exclusions and the prices from the config, with the stale-checked writes. */
export function useModelSettings() {
  const config = useConfig();
  // Read with the page, so the alias form opens already knowing where a rule can work.
  const accounts = useCredentials();
  const usable = signedIn(accounts.data?.credentials);
  const action = useAction("models");
  const write = useConfigWrite(action);
  const apply = useConfigChanges(action);
  const data = config.data;
  const aliases = (channel: Channel) => data && readAliases(data, channel);
  const excluded = (channel: Channel) => data && excludedPatterns(data, channel);
  const entries = () => {
    const unnamed = (n: number) => t("providers.group.unnamed", { n });
    return data ? entriesOf(data, undefined, unnamed).flatMap(([, groups]) => groups) : [];
  };
  /** Excludes the patterns, or allows them again, for the accounts and every key group at once. */
  const setExcluded = async (
    channel: Channel,
    patterns: readonly string[],
    to: "excluded" | "allowed",
    done: string,
  ) => {
    if (!data) return false;
    return apply(
      () => {
        const changes = exclusionChanges(data, channel, patterns, to);
        if (!changes.length) throw new ConfigChangedError(exclusionPath(channel));
        return changes.map((change) => ({ ...change, unset: absent }));
      },
      done,
      namedPart,
      true,
    );
  };

  return {
    config,
    usable,
    isLoadingAccounts: accounts.isPending,
    busy: action.busy,
    aliases,
    excluded,
    /** The operator's own prices, by model or pattern. */
    prices: ownPrices(data),
    ...priceWrites(apply, useQueryClient()),
    addAlias: async (channel: Channel, alias: Alias) => {
      if (!data) return false;
      // With the entries the page leaves out, which the write keeps.
      const stored = readList<Alias>(data, "model-alias", channel);
      const done = t("models.add.added", { alias: alias.alias });
      const path = configPath("model-alias", channel);
      return write(path, [...stored, alias], done, undefined, true);
    },
    isExcluded: (channel: Channel, pattern: string) => !!data && isExcluded(data, channel, pattern),
    canExclude: (channel: Channel) => !data || canExclude(data, channel),
    /** The OpenAI-compatible groups an exclusion of `pattern` does not reach. */
    stillServing: (pattern: string) => stillServing(entries(), pattern),
    /** The names of the groups and keys that lose the rule when it is allowed again. */
    holders: (row: RuleRow) =>
      holders(entries(), row.channel, row.pattern).map(({ name, key }) =>
        key ? keyName(name, key) : name,
      ),
    exclude: (channel: Channel, patterns: string[]) => {
      const done = excludedNotice(entries(), channel, patterns);
      return setExcluded(channel, patterns, "excluded", done);
    },
    /** Removes the alias, or allows the pattern again; true when it was stored. */
    removeRule: async (row: RuleRow) => {
      if (row.kind === "excluded") {
        const allowed = t("models.rules.allowed", { model: row.pattern });
        return setExcluded(row.channel, [row.pattern], "allowed", allowed);
      }
      if (!data) return false;
      const done = t("models.rules.aliasRemoved", { alias: row.alias ?? "" });
      const path = configPath("model-alias", row.channel);
      return write(path, () => withoutAlias(data, row, path), done, undefined, true);
    },
  };
}

export type ModelSettings = ReturnType<typeof useModelSettings>;
