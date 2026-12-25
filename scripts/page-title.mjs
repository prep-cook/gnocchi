/**
 * The page's title, or the one that reads `name`. It is an h2 announced at level 1 through
 * aria-level, which Playwright's getByRole does not read on a heading tag.
 */
export function pageTitle(page, name) {
  const titles = page.locator('[role=main] :is(h1, [aria-level="1"])');
  return name ? titles.filter({ hasText: new RegExp(`^${name}$`) }) : titles.first();
}
