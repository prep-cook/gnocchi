import { useConfig, useConfigWrite } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { rowsOf, rulesOf, type Kind, type Rule } from "./rules.ts";

export const rulesPath = (kind: Kind) => `requests/payload/${kind}`;

/** The config's payload rules as rows, and the one write that replaces a kind's list. */
export function useRules() {
  const config = useConfig();
  const action = useAction("payload");
  const write = useConfigWrite(action);
  const change = async (kind: Kind, next: (rules: Rule[]) => Rule[], success: string) => {
    const { data } = config;
    if (!data) return false;
    return write(rulesPath(kind), () => next(rulesOf(data, kind)), success, undefined, true);
  };
  return { config, action, rows: config.data && rowsOf(config.data), change };
}
