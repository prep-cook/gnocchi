import type { Row } from "../../lib/accountRows.ts";
import { showOf, type Entry } from "../../lib/providerGroups.ts";
import { keyStepOf, stepOf } from "../../lib/triage.ts";

/** How many accounts can serve, of all, and how many providers they belong to. */
export const accountsOf = (rows: Row[]) => ({
  ready: rows.filter((r) => r.view.ready).length,
  total: rows.length,
  providers: new Set(rows.map((r) => r.provider)).size,
});

/**
 * The provider key groups, how many of them can serve and how many providers they are: each
 * OpenAI-compatible group is a provider of its own. `ready` is null while one of them is unknown.
 */
export function keyGroupsOf(entries: Entry[]) {
  const steps = entries.map((e) => keyStepOf(showOf(e)));
  const providers = new Set(
    entries.map((e) => (e.family === "openai-compatibility" ? `group:${e.name}` : e.family)),
  );
  return {
    ready: steps.includes("unknown")
      ? null
      : steps.filter((step) => step === "serving" || step === "partly").length,
    total: entries.length,
    providers: providers.size,
  };
}

/** What only a person can bring back: accounts and provider key groups. */
export const needsOperator = (rows: Row[], entries: Entry[]) => ({
  accounts: rows.filter((r) => stepOf(r.view) === "act").length,
  keys: entries.filter((e) => keyStepOf(showOf(e)) === "act").length,
});

/** Whether the server has nothing to serve with: no account file and no provider key group. */
export const isUnused = (files: unknown[], entries: Entry[]) => !files.length && !entries.length;
