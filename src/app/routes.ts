import { createElement, lazy, useState, type ComponentType } from "react";
import type { IconProps } from "@astryxdesign/core/Icon";
import { icons } from "../components/icons.ts";
import { t } from "../lib/i18n.ts";
import { PageLoadError, pageChunks, type Chunk } from "./chunks.ts";

type RouteId = keyof typeof pageChunks;

type PageRoute = {
  /** The hash segment: `#accounts`. */
  id: RouteId;
  page: ComponentType;
  preload(): Promise<unknown>;
};

function page(source: Chunk<{ default: ComponentType }>) {
  const Lazy = lazy(() =>
    source.load().catch((cause: unknown) => {
      throw new PageLoadError("Page chunk failed to load", { cause });
    }),
  );
  // A chunk already in renders at once (chunks.ts); the choice is kept for the visit, so a chunk
  // arriving later does not remount the page.
  function Page() {
    const [shown] = useState(() => source.loaded()?.default ?? Lazy);
    return createElement(shown);
  }
  return {
    page: Page,
    // A failed prefetch is retried by the visit itself, which reports it.
    preload: () => source.load().catch(() => undefined),
  };
}

/** The pages; the first route is the landing page. Dialogs are `?open=` over any of them. */
export const routes: readonly PageRoute[] = (Object.keys(pageChunks) as RouteId[]).map((id) => ({
  id,
  ...page(pageChunks[id]),
}));

/** One side-nav item: a route, or with `view` the second page of one (`#models?view=payload`). */
export type NavItem = {
  route: RouteId;
  view?: string;
  title(): string;
  icon: IconProps["icon"];
};

type NavSection = {
  id: string;
  /** None over the first items, which stand alone. */
  title?: () => string;
  items: readonly NavItem[];
};

/** The side nav. Settings is not here: it stands in the nav's footer and opens a dialog. */
export const navSections: readonly NavSection[] = [
  {
    id: "top",
    items: [
      { route: "overview", title: () => t("app.nav.overview"), icon: icons.overview },
      { route: "attention", title: () => t("app.nav.attention"), icon: icons.attention },
    ],
  },
  {
    id: "accounts",
    title: () => t("app.nav.accounts"),
    items: [
      { route: "accounts", title: () => t("app.nav.accounts"), icon: icons.accounts },
      { route: "clients", title: () => t("keys.page.title"), icon: icons.keys },
    ],
  },
  {
    id: "models",
    title: () => t("app.nav.models"),
    items: [
      { route: "models", title: () => t("app.nav.models"), icon: icons.models },
      {
        route: "models",
        view: "payload",
        title: () => t("app.nav.payload"),
        icon: icons.payload,
      },
    ],
  },
  {
    id: "records",
    title: () => t("app.nav.records"),
    items: [
      { route: "activity", title: () => t("app.nav.usage"), icon: icons.requests },
      { route: "activity", view: "logs", title: () => t("app.nav.logs"), icon: icons.logs },
    ],
  },
];

const navItems = navSections.flatMap((s) => s.items);

export const hrefOf = ({ route, view }: NavItem) => `#${route}${view ? `?view=${view}` : ""}`;

/** The side-nav item of the page shown. */
export function navItemOf(route: PageRoute, view?: string): NavItem {
  const own = navItems.filter((i) => i.route === route.id);
  return own.find((i) => i.view === view) ?? own[0];
}

/** The longest search an address is read with: a list matches every row of its against it. */
const MAX_SEARCH = 200;

/**
 * The page a hash names, the rest of its path and its query (`#accounts/<id>?provider=codex`); an
 * unknown or empty hash opens the first page. `path` is the hash before the query, as written.
 */
export function parseHash(hash: string) {
  const raw = hash.slice(1);
  const mark = raw.indexOf("?");
  const path = mark < 0 ? raw : raw.slice(0, mark);
  let value = path;
  try {
    value = decodeURIComponent(path);
  } catch {
    // A malformed escape is read as written.
  }
  const [id = "", ...rest] = value.split("/");
  const params = Object.fromEntries(new URLSearchParams(mark < 0 ? "" : raw.slice(mark + 1)));
  if (params.q) params.q = params.q.slice(0, MAX_SEARCH);
  return {
    route: routes.find((r) => r.id === id) ?? routes[0],
    arg: rest.join("/"),
    path,
    params,
  };
}
