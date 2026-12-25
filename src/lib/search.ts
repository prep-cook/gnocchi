export function matchesWords(fields: readonly (string | null | undefined)[], search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fields.filter(Boolean).join("\n").toLowerCase();
  return words.every((word) => text.includes(word));
}

/** The first 8 of `list` whose text holds every word of `search`; none before two characters. */
export const findFew = <T>(
  list: readonly T[],
  search: string,
  textsOf: (item: T) => readonly (string | null | undefined)[],
): T[] =>
  search.trim().length < 2
    ? []
    : list.filter((item) => matchesWords(textsOf(item), search)).slice(0, 8);
