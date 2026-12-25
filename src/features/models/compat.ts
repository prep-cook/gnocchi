// The models of the OpenAI-compatible groups. Each group serves the ones it lists, under its own
// name as the provider; one that lists none has no row.
import { accountsHref } from "../../lib/accountRows.ts";
import type { Entry } from "../../lib/providerGroups.ts";
import { groupFilter, type Down, type ModelRow } from "./modelConfig.ts";
import { mayServe, stepOfKeys } from "./serving.ts";

/** What clients can ask for, each once: the server registers an alias in place of the model's name. */
function listed({ group }: Entry) {
  const models = new Map<string, string | undefined>();
  for (const model of group.models ?? []) {
    const alias = String(model.alias ?? "").trim();
    const name = String(model.name ?? "").trim();
    const id = alias || name;
    if (id && !models.has(id)) models.set(id, name && name !== id ? name : undefined);
  }
  return models;
}

/**
 * The rows of the groups that list models, in the groups' order. A model is down when its group
 * cannot serve and no other source serves what clients ask for; `isServed` is undefined while that
 * is unknown. The server leaves out a group without a base URL.
 */
export function compatRows(
  entries: Entry[],
  isServed: ((id: string) => boolean) | undefined,
): ModelRow[] {
  return entries
    .filter((e) => e.family === "openai-compatibility" && e.group["base-url"])
    .flatMap((entry) => {
      const cannot = !mayServe([entry]);
      return [...listed(entry)].map(([id, upstream]): ModelRow => {
        const down: Down | undefined =
          cannot && isServed && !isServed(id)
            ? { why: stepOfKeys(entry), to: "why", href: accountsHref({ provider: entry.family }) }
            : undefined;
        return {
          key: `${groupFilter(entry.name)}/${id}`,
          channel: "openai-compatibility",
          groupName: entry.name,
          id,
          name: upstream ?? id,
          context: 0,
          output: 0,
          aliases: [],
          upstream,
          down,
        };
      });
    });
}
