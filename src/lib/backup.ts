// The configuration as a file: its name, and what importing one would change.
import type { ConfigReceipt } from "./api/config.ts";

const two = (n: number) => String(n).padStart(2, "0");

/** The export's file name, with the operator's own date. */
export const exportName = (now: Date) =>
  `cooker-config-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;

/** The `@id` of each key a provider holds, in a resource as a change shows it. */
function keyIds(shown: unknown): string[] {
  const keys = (shown as { spec?: { keys?: unknown } } | null)?.spec?.keys;
  return Array.isArray(keys) ? keys.map((k: { "@id"?: string } | null) => String(k?.["@id"])) : [];
}

/**
 * The resources an import adds, changes and removes, and the stored keys the changed ones lose:
 * those cannot be brought back.
 */
export function importCounts(changes: ConfigReceipt["changes"]) {
  const counts = { added: 0, changed: 0, removed: 0, lostKeys: 0 };
  for (const { before, after } of changes) {
    if (before === null || before === undefined) counts.added++;
    else if (after === null || after === undefined) counts.removed++;
    else {
      counts.changed++;
      const kept = new Set(keyIds(after));
      counts.lostKeys += keyIds(before).filter((id) => !kept.has(id)).length;
    }
  }
  return counts;
}
