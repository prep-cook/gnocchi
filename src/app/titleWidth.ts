/**
 * The narrowest width that holds `title` on at most two lines. It breaks only after a space, so a
 * Chinese title, whose words nothing marks, keeps to one. `widthOf` measures a part on one line.
 */
export function twoLineWidth(title: string, widthOf: (from: number, to: number) => number) {
  let narrowest = widthOf(0, title.length);
  for (let at = 1; at < title.length; at++)
    if (title[at - 1] === " ")
      narrowest = Math.min(narrowest, Math.max(widthOf(0, at), widthOf(at, title.length)));
  return narrowest;
}
