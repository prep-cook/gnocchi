// Which keys the table shows in full, and for how long. Apart from React so it can be tested.

/**
 * A key is masked again after this long. A tab that cannot reach the server never hears that its
 * session was revoked, so the screen does not wait for that.
 */
export const SHOWN_MS = 5 * 60_000;

type Shown<T> = Record<string, T | undefined>;

/** Shows `value` for the key `id`, or masks it without one; a shown value is taken back in time. */
export function showFor<T>(
  update: (change: (was: Shown<T>) => Shown<T>) => void,
  id: string,
  value: T | undefined,
) {
  update((was) => ({ ...was, [id]: value }));
  if (value === undefined) return;
  // One shown anew since has its own time.
  setTimeout(
    () => update((was) => (was[id] === value ? { ...was, [id]: undefined } : was)),
    SHOWN_MS,
  );
}
