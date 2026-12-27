import {
  useConfig,
  useConfigChanges,
  useConfigWrite,
  useCredentials,
} from "../../app/serverQueries.ts";
import { familyName } from "../../components/keyFamilies.ts";
import { failureNotice, useAction } from "../../app/useAction.ts";
import { ApiError } from "../../lib/api/client.ts";
import { ConfigChangedError } from "../../lib/api/config.ts";
import { removeConfirmed } from "../../lib/api/configRemoval.ts";
import { absent } from "../../lib/configPath.ts";
import { list, t } from "../../lib/i18n.ts";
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

/** Each family's aliases and exclusions from the config, with the stale-checked writes. */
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
    addAlias: async (channel: Channel, alias: Alias) => {
      const stored = aliases(channel);
      if (!stored) return false;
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
      const stored = aliases(row.channel);
      if (!stored) return false;
      const done = t("models.rules.aliasRemoved", { alias: row.alias ?? "" });
      const path = configPath("model-alias", row.channel);
      const without = () => removeConfirmed(stored, row.index, row.confirmed, path);
      return write(path, without, done, undefined, true);
    },
  };
}

export type ModelSettings = ReturnType<typeof useModelSettings>;
