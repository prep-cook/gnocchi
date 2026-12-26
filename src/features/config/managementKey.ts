// What a new management key has to be, apart from React so it can be tested.

export type KeyProblem = {
  field: "key" | "again";
  problem: "required" | "invalid" | "hash" | "mismatch";
};

/**
 * The server hashes at most 72 bytes, and the key is sent in a header: the spaces around it are
 * lost there and not every character arrives as typed, so such a key could never sign in.
 */
const USABLE = /^[ -~]{1,72}$/;

/** The server stores a value that starts like this as a finished bcrypt hash, which no key matches. */
const HASHED = /^\$2[aby]\$/;

/** What keeps `key`, typed again as `again`, from being stored; null when nothing does. */
export function newKeyProblem(key: string, again: string): KeyProblem | null {
  if (!key) return { field: "key", problem: "required" };
  // "$secret" is how a config shows a stored secret, and writing it keeps that one.
  if (!USABLE.test(key) || key !== key.trim() || key === "$secret")
    return { field: "key", problem: "invalid" };
  if (HASHED.test(key)) return { field: "key", problem: "hash" };
  return key === again ? null : { field: "again", problem: "mismatch" };
}
