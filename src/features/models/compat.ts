// The models of the OpenAI-compatible groups. Each group serves the ones it lists, under its own
// name as the provider; one that lists none has no row.
import { accountsHref } from "../../lib/accountRows.ts";
import { entryId, type Entry } from "../../lib/providerGroups.ts";
import type { Down, ModelRow } from "./modelConfig.ts";
import { askedAs, mayServe, registeredIds, stepOfKeys } from "./serving.ts";

/** What clients can ask for, each once, with the provider's own names of the models that serve it. */
function listed({ group }: Entry) {
  const models = new Map<string, string[]>();
  for (const model of group.models ?? []) {
    const id = askedAs(model);
    const name = String(model.name ?? "").trim() || id;
    const names = models.get(id) ?? [];
    if (id && !names.includes(name)) models.set(id, [...names, name]);
  }
  return models;
}

/**
 * The rows of the groups that list models, in the groups' order. A model is down when its group
 * cannot serve and no other source serves what clients ask for; `isServed` is undefined while that
 * is unknown. A group's prefix is one more ID for each model, and the only one when it is forced.
 * The server leaves out a group without a base URL.
 */
export function compatRows(
  entries: Entry[],
  isServed: ((id: string) => boolean) | undefined,
  isPrefixForced = false,
): ModelRow[] {
  return entries
    .filter((e) => e.family === "openai-compatibility" && e.group["base-url"])
    .flatMap((entry) => {
      const cannot = !mayServe([entry]);
      return [...listed(entry)].map(([asked, names]): ModelRow => {
        const [id, ...aliases] = registeredIds(entry.group, asked, isPrefixForced);
        const down: Down | undefined =
          cannot && isServed && !isServed(id)
            ? { why: stepOfKeys(entry), to: "why", href: accountsHref({ provider: entry.family }) }
            : undefined;
        return {
          key: `${entryId(entry)}/${id}`,
          channel: "openai-compatibility",
          groupName: entry.name,
          id,
          name: names[0],
          context: 0,
          output: 0,
          aliases,
          upstream: names[0] === asked ? undefined : names[0],
          ...(names.length > 1 && { upstreams: names }),
          down,
        };
      });
    });
}
