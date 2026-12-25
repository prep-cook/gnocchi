// The configuration as a file: its name, and what importing one would change.
import type { ConfigReceipt } from "./api/config.ts";

const two = (n: number) => String(n).padStart(2, "0");

/** The export's file name, with the operator's own date. */
export const exportName = (now: Date) =>
  `cooker-config-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;

/** The resources an import adds, changes and removes. */
export function importCounts(changes: ConfigReceipt["changes"]) {
  const counts = { added: 0, changed: 0, removed: 0 };
  for (const { before, after } of changes) {
    if (before === null || before === undefined) counts.added++;
    else if (after === null || after === undefined) counts.removed++;
    else counts.changed++;
  }
  return counts;
}

/** What an export shows in place of a secret; a file that says it keeps the stored one. */
const SECRET = "$secret";

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Whether `next` is the entry `now` in everything but its secrets and its `@id`. */
function isSameEntry(now: unknown, next: unknown): boolean {
  if (now === SECRET) return true;
  if (Array.isArray(now))
    return (
      Array.isArray(next) &&
      now.length === next.length &&
      now.every((item, i) => isSameEntry(item, next[i]))
    );
  if (!isObject(now)) return now === next;
  const other = isObject(next) ? next : {};
  return Object.keys({ ...now, ...other }).every(
    (name) => name === "@id" || isSameEntry(now[name], other[name]),
  );
}

/**
 * The secrets of `now` for which `next` has nothing: no `$secret` to keep it, no value in its place.
 * List entries pair as the server pairs them: by `@id`, else by everything that is not secret.
 */
function lostIn(now: unknown, next: unknown): number {
  if (now === SECRET) return next === undefined || next === null || next === "" ? 1 : 0;
  if (Array.isArray(now)) {
    const rest: unknown[] = Array.isArray(next) ? next.slice() : [];
    return now.reduce<number>((lost, item: unknown) => {
      const id = isObject(item) ? item["@id"] : undefined;
      const named = rest.findIndex((other) => id && isObject(other) && other["@id"] === id);
      const at =
        named >= 0
          ? named
          : rest.findIndex((o) => !(isObject(o) && o["@id"]) && isSameEntry(item, o));
      return lost + lostIn(item, at < 0 ? undefined : rest.splice(at, 1)[0]);
    }, 0);
  }
  if (!isObject(now)) return 0;
  return Object.entries(now).reduce(
    (lost, [name, value]) => lost + lostIn(value, isObject(next) ? next[name] : undefined),
    0,
  );
}

type Resource = { kind: string; id: string; spec: unknown };

/**
 * What importing `file` would delete of the secrets in `now`, the server's export: the number inside
 * the resources that stay, and whether the management key is among them or goes with its resource.
 */
export function secretsLost(now: readonly Resource[], file: unknown) {
  const listed = isObject(file) && Array.isArray(file.resources) ? file.resources : [];
  const inFile = ({ kind, id }: Resource) =>
    listed.find(
      (other): other is Resource => isObject(other) && other.kind === kind && other.id === id,
    );
  let keys = 0;
  let managementKey = false;
  for (const resource of now) {
    const kept = inFile(resource);
    if (kept) keys += lostIn(resource.spec, kept.spec);
    if (resource.kind !== "setting" || resource.id !== "management") continue;
    const spec = kept?.spec;
    const held = isObject(resource.spec) ? resource.spec["secret-key"] : undefined;
    managementKey = lostIn(held, isObject(spec) ? spec["secret-key"] : undefined) > 0;
  }
  return { keys, managementKey };
}
