/**
 * Where focus goes once the row `left` has left its group: the first row after it, as the rows
 * stood before, that is still shown. Undefined when there is none, which sends it to the search
 * field.
 */
export const focusAfter = (before: readonly string[], shown: readonly string[], left: string) =>
  before.slice(before.indexOf(left) + 1).find((key) => shown.includes(key));
