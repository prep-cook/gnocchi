// The model names a field holds, and what it offers while one is typed.

/**
 * `names` with what was added: each part between commas, without the blanks around it. One that
 * `names` holds in any casing is not added again.
 */
export function withNames(names: readonly string[], added: readonly string[]) {
  const next = [...names];
  const held = new Set(names.map((name) => name.toLowerCase()));
  for (const name of added.flatMap((each) => each.split(/[,，]/)).map((each) => each.trim())) {
    const same = name.toLowerCase();
    if (!name || held.has(same)) continue;
    held.add(same);
    next.push(name);
  }
  return next;
}

/**
 * The names in a pasted text: line breaks, commas and white space part them, and `name = alias`
 * stays one.
 */
export const pastedNames = (text: string) =>
  (text.match(/(?:[^\S\r\n]*=[^\S\r\n]*|[^\s,，])+/g) ?? []).map((name) => name.trim());

/**
 * What a model field offers for `query`: what was typed, or the served name it spells, stands
 * first so that Enter takes it, and then the served names that hold it.
 */
export function modelChoices(served: readonly string[], query: string) {
  const typed = query.trim();
  if (!typed) return [...served];
  const sought = typed.toLowerCase();
  const found = served.filter((name) => name.toLowerCase().includes(sought));
  const spelled = found.find((name) => name.toLowerCase() === sought) ?? typed;
  return [spelled, ...found.filter((name) => name !== spelled)];
}
