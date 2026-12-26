// The selection as a store for the checkboxes of one card's rows: each reads only its own state.

type State = {
  selected: ReadonlySet<string>;
  /** The ids of the rows the card lists, drawn or not: what its header checkbox speaks for. */
  listed: string[];
};

export function createTicks(first: State) {
  let now = first;
  const listeners = new Set<() => void>();
  return {
    get: () => now,
    set: (next: State) => {
      now = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Ticks = ReturnType<typeof createTicks>;
