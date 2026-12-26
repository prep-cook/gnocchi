import { matchesWords } from "./search.ts";

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");

/** A random client key: "sk-" and 48 hex characters. */
export const newKey = () => `sk-${hex(crypto.getRandomValues(new Uint8Array(24)))}`;

/**
 * A random version 4 UUID. `crypto.randomUUID` exists only in a secure context, and the dashboard
 * is also opened over plain HTTP.
 */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return hex(bytes).replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
export const mask = (k: string) => (k.length > 10 ? `${k.slice(0, 3)}…${k.slice(-4)}` : "••••");

/** What a client key is called: the operator's name, when it has one, and the server's masked key. */
type Named = { description?: string; masked_key: string };

/** The name the page shows for a key. */
export const keyName = (key: Named) =>
  [key.description?.trim(), key.masked_key].filter((name) => !!name).join(" · ");

/** The keys whose name or masked key holds every word of `search`. */
export const keysMatching = <T extends Named>(keys: T[], search: string) =>
  keys.filter((key) => matchesWords([keyName(key)], search));

/** What the page can tell is wrong with a typed key before it asks the server anything. */
export function keyProblem(key: string): "required" | "spaces" | null {
  if (!key || key === "$secret") return "required";
  return /\s/.test(key) ? "spaces" : null;
}

/** Whether `name`, which lists and logs show in full, holds the value of one of `keys`. */
export const holdsKey = (name: string, keys: readonly string[]) =>
  keys.some((key) => name.includes(key));

/** What the key with resource id `id` is called: its name, else its masked key. */
export const nameOfId = (keys: readonly (Named & { id: string })[], id: string) => {
  const key = keys.find((entry) => entry.id === id);
  return key && (key.description?.trim() || key.masked_key);
};
