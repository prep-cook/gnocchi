import { t } from "./i18n.ts";
import { matchesWords } from "./search.ts";

/** A random client key: "sk-" and 48 hex characters. */
export const newKey = () =>
  `sk-${Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, "0")).join("")}`;
export const mask = (k: string) => (k.length > 10 ? `${k.slice(0, 3)}…${k.slice(-4)}` : "••••");

/** What a client key is called: the operator's name and the server's masked key, when it has them. */
type Named = { id: string; description?: string; masked_key?: string };

/**
 * The name the page shows for the key at `index` of the list. A server that gives neither a name
 * nor a masked key leaves its place in the list, with the start of the ID that the revoke dialog
 * and the selectors repeat.
 */
export function keyName(key: Named, index: number) {
  const names = [key.description?.trim(), key.masked_key].filter((name) => !!name);
  if (names.length) return names.join(" · ");
  return t("app.clientKey.unnamed", { n: index + 1, id: key.id.slice(0, 8) });
}

/** The keys whose name or masked key holds every word of `search`. */
export const keysMatching = <T extends Named>(keys: T[], search: string) =>
  keys.filter((key, index) => matchesWords([keyName(key, index)], search));

/** What the page can tell is wrong with a typed key before it asks the server anything. */
export function keyProblem(key: string): "required" | "spaces" | null {
  if (!key || key === "$secret") return "required";
  return /\s/.test(key) ? "spaces" : null;
}
