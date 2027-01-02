import { useConfig, useConfigChanges } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import type { Config } from "../../lib/api/config.ts";
import { absent, storedValue } from "../../lib/configPath.ts";
import { rowsOf, rulesPath, type Kind, type Rule } from "./rules.ts";

/** The config's payload rules as rows, and the one write that replaces the lists `next` names. */
export function useRules() {
  const config = useConfig();
  const action = useAction("payload");
  const apply = useConfigChanges(action);
  const change = async (
    next: (config: Config) => Partial<Record<Kind, Rule[]>>,
    success: string,
  ) => {
    const { data } = config;
    if (!data) return false;
    const changes = () =>
      Object.entries(next(data)).map(([kind, rules]) => {
        const path = rulesPath(kind as Kind);
        return { path, before: storedValue(data, path), next: rules, unset: absent };
      });
    return apply(changes, success, undefined, true);
  };
  return { config, action, rows: config.data && rowsOf(config.data), change };
}
