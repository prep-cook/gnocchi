// The app frame, from the Astryx page template shell-side-nav: AppShell with one collapsible,
// resizable SideNav: its heading on top, Search, the pages of routes.ts in their sections, Settings
// and Sign out in the footer, and language, colour mode and GitHub in the footer icon row beside
// the collapse button. On phones AppShell turns the nav into its drawer behind its own bar. There is no
// top bar.

import { lazy, Suspense, useEffect, useState } from "react";
import { AppShell, useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Badge } from "@astryxdesign/core/Badge";
import { Center } from "@astryxdesign/core/Center";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Kbd } from "@astryxdesign/core/Kbd";
import {
  SideNav,
  SideNavHeading,
  SideNavItem,
  SideNavSection,
  useSideNavCollapse,
} from "@astryxdesign/core/SideNav";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { icons } from "../components/icons.ts";
import { githubIcon } from "../components/ProviderIcon.tsx";
import { useAttentionCount } from "./useAttention.ts";
import { t } from "../lib/i18n.ts";
import { dashboardUrl } from "../lib/repository.ts";
import { layout } from "../themes/site/layout.ts";
import { BrandIcon } from "./Brand.tsx";
import { GoToPage } from "./GoToPage.tsx";
import { PageWarning } from "./Notices.tsx";
import { ColorModeToggle, LanguageMenu } from "./PreferenceMenus.tsx";
import { QueryBoundary } from "./QueryBoundary.tsx";
import { hrefOf, navItemOf, navSections, routes, type NavItem } from "./routes.ts";
import { ServerUnreachable } from "./ServerUnreachable.tsx";
import { useSearchKey } from "./searchKey.ts";
import { useSession } from "./Session.tsx";
import { useOpenSettings } from "./settingsEntry.ts";
import { useDocumentTitle } from "./useDocumentTitle.ts";
import { leaveOrAsk, useBlockedNavigation, useHashParams, useHashRoute } from "./useHashRoute.ts";

/** The title is drawn at level 2 and announced at level 1, so its tag alone does not name it. */
const pageTitle = '[role=main] :is(h1, [aria-level="1"])';

/**
 * Keyboard and screen-reader focus moves to the page title after sign-in and after every page
 * change: the shell only mounts once a key is accepted, and the sign-in field it replaces is gone.
 */
function FocusHeading() {
  useEffect(() => {
    const focus = () => {
      const heading = document.querySelector<HTMLElement>(pageTitle);
      if (!heading) return;
      heading.tabIndex = -1;
      // A heading is a reading position, not a control: no focus ring around the title.
      heading.focus({ focusVisible: false });
    };
    focus();
    // A phone's drawer is still closing, and gives the focus back to its button when it has.
    const drawer = document.querySelector("dialog[open]");
    const afterClose = () => requestAnimationFrame(focus);
    drawer?.addEventListener("close", afterClose, { once: true });
    return () => drawer?.removeEventListener("close", afterClose);
  }, []);
  return null;
}

/** How many things need a person, on the item of the page that lists them. */
function AttentionBadge() {
  const count = useAttentionCount();
  return count ? <Badge label={count} variant="error" /> : null;
}

/**
 * The pages in `navSections`, each under its section's small heading, never collapsed. In the
 * collapsed rail every page is its own icon, so reaching one is one click.
 */
function PageSections({ current }: { current: NavItem }) {
  const { isCollapsed } = useSideNavCollapse();
  return navSections.map((section) => (
    <SideNavSection
      key={section.id}
      title={section.title?.() ?? t("app.palette.pages")}
      isHeaderHidden={isCollapsed || !section.title}
    >
      {section.items.map((item) => (
        <SideNavItem
          key={hrefOf(item)}
          label={item.title()}
          icon={item.icon}
          href={hrefOf(item)}
          isSelected={item === current}
          endContent={item.route === "attention" ? <AttentionBadge /> : undefined}
        />
      ))}
    </SideNavSection>
  ));
}

/** Opens "Go to page", in the drawer too, which then makes room for it. */
function SearchItem({ onSearch }: { onSearch: () => void }) {
  const { isMobile, closeMobileNav } = useAppShellMobile();
  const isTouch = useMediaQuery(layout.touch);
  return (
    <SideNavSection title={t("app.nav.search")} isHeaderHidden>
      <SideNavItem
        label={t("app.nav.search")}
        icon={icons.search}
        endContent={isTouch ? undefined : <Kbd keys="mod+k" />}
        onClick={() => {
          if (isMobile) closeMobileNav();
          onSearch();
        }}
      />
    </SideNavSection>
  );
}

/** Language, colour mode and the project: as tall as the menu button beside them in the phone's bar. */
function FooterIcons() {
  const size = useAppShellMobile().isMobile ? "md" : "sm";
  return (
    <>
      <LanguageMenu size={size} alignment="start" />
      <ColorModeToggle size={size} />
      <IconButton
        label={t("app.nav.github")}
        tooltip={t("app.nav.github")}
        variant="ghost"
        size={size}
        icon={<Icon icon={githubIcon} size={size} />}
        href={dashboardUrl}
        target="_blank"
        rel="noreferrer"
      />
    </>
  );
}

function PageNav({ current, onSearch }: { current: NavItem; onSearch: () => void }) {
  const { signOut } = useSession();
  const openSettings = useOpenSettings();
  return (
    <SideNav
      collapsible
      // Astryx keeps the width and the collapsed rail in localStorage under this key (read and
      // written in try/catch), so someone who prefers the rail keeps it across reloads. Collapsed,
      // each page is one icon with its name as SideNavItem's own tooltip (PageSections).
      resizable={{ ...layout.sidebar, autoSaveId: "cooker-side-nav" }}
      header={
        <SideNavHeading
          heading={t("app.brand.name")}
          // The mark itself: NavIcon would paint an accent disc behind it.
          icon={<Icon icon={BrandIcon} size="lg" />}
          headingHref={`#${routes[0].id}`}
        />
      }
      // The slot SideNav also stacks in the collapsed rail.
      footerIcons={<FooterIcons />}
      footer={
        <SideNavSection title={t("app.nav.footer")} isHeaderHidden>
          <SideNavItem
            label={t("app.settings.title")}
            icon={icons.settings}
            onClick={() => openSettings()}
          />
          {/* Asked like a page change; a sign-out the server forces (Session.tsx) is not. */}
          <SideNavItem
            label={t("app.nav.signOut")}
            icon={icons.signOut}
            onClick={() => leaveOrAsk(() => void signOut())}
          />
        </SideNavSection>
      }
    >
      <SearchItem onSearch={onSearch} />
      <PageSections current={current} />
    </SideNav>
  );
}

const loadConnect = () => import("../features/connect/index.ts");
const loadSettings = () => import("./settings/SettingsDialog.tsx");
const Connect = lazy(loadConnect);
const SettingsDialog = lazy(loadSettings);

/** The dialogs that open over whichever page asked for them, `?open=<id>`. */
function Dialogs() {
  const [{ open }, setParams] = useHashParams();
  // With what each keeps in the query, so the next opening starts clean.
  const close = (...own: string[]) =>
    setParams(Object.fromEntries(["open", ...own].map((key) => [key, undefined])), "push");
  return (
    <QueryBoundary resetKey={open ?? ""}>
      <Suspense fallback={null}>
        {open === "connect" && <Connect onClose={() => close("connect")} />}
        {open === "settings" && (
          <SettingsDialog onClose={() => close("section", "setting", "key")} />
        )}
      </Suspense>
    </QueryBoundary>
  );
}

/**
 * Every page's chunk is fetched once the browser is idle after sign-in, so the first visit to a
 * page does not wait for its chunks (a first visit to Accounts fetched 13 of them).
 */
function usePrefetchPages() {
  useEffect(() => {
    const prefetch = () => {
      for (const r of routes) void r.preload();
      void loadConnect();
      void loadSettings();
    };
    if (!("requestIdleCallback" in window)) {
      const timer = setTimeout(prefetch, 1000);
      return () => clearTimeout(timer);
    }
    const idle = requestIdleCallback(prefetch);
    return () => cancelIdleCallback(idle);
  }, []);
}

/** Asked when a page change or sign-out would drop unsaved edits (the guard in useHashRoute.ts). */
function DiscardChanges() {
  const { isBlocked, stay, discard } = useBlockedNavigation();
  return (
    <ConfirmDialog
      isOpen={isBlocked}
      onOpenChange={(open) => !open && stay()}
      title={t("app.unsaved.title")}
      description={t("app.unsaved.description")}
      actionLabel={t("app.unsaved.discard")}
      cancelLabel={t("app.unsaved.keep")}
      onAction={discard}
    />
  );
}

export function Shell() {
  const { route } = useHashRoute();
  const [{ view }] = useHashParams();
  const current = navItemOf(route, view);
  const title = current.title();
  // Two pages can share a route (Models and Payload rules), so the route alone does not name one.
  const page = hrefOf(current);
  useDocumentTitle(t("app.document.pageTitle", { title }));
  usePrefetchPages();
  useSearchKey();
  const [isSearching, setSearching] = useState(false);
  const Page = route.page;

  return (
    <AppShell
      contentPadding={0}
      sideNav={<PageNav current={current} onSearch={() => setSearching(true)} />}
    >
      <ServerUnreachable />
      <QueryBoundary resetKey={page}>
        <Suspense
          key={route.id}
          fallback={
            <Center axis="both" padding={10}>
              <Spinner aria-label={t("app.read.loading", { what: title })} />
            </Center>
          }
        >
          <PageWarning />
          <Page />
          <FocusHeading key={page} />
        </Suspense>
      </QueryBoundary>
      <Dialogs />
      <GoToPage isOpen={isSearching} onOpenChange={setSearching} />
      <DiscardChanges />
    </AppShell>
  );
}
