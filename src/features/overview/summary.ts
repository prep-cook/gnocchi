import type { Row } from "../../lib/accountRows.ts";
import { showOf, type Entry } from "../../lib/providerGroups.ts";
import { keyStepOf, stepOf } from "../../lib/triage.ts";

/** How many accounts can serve, of all, and how many providers they belong to. */
export const accountsOf = (rows: Row[]) => ({
  ready: rows.filter((r) => r.view.ready).length,
  total: rows.length,
  providers: new Set(rows.map((r) => r.provider)).size,
});

/** What only a person can bring back: accounts and provider key groups. */
export const needsOperator = (rows: Row[], entries: Entry[]) => ({
  accounts: rows.filter((r) => stepOf(r.view) === "act").length,
  keys: entries.filter((e) => keyStepOf(showOf(e)) === "act").length,
});

/** Whether the server has nothing to serve with: no account file and no provider key group. */
export const isUnused = (files: unknown[], entries: Entry[]) => !files.length && !entries.length;
