// The app frame, from the Astryx page template shell-side-nav: AppShell with one collapsible,
// resizable SideNav: its heading on top, the pages of routes.ts in their sections, Settings and
// Sign out in the footer, and language and colour mode in the footer icon row beside the collapse
// button. On phones AppShell turns the nav into its drawer behind its own bar. There is no
// top bar.

import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Badge } from "@astryxdesign/core/Badge";
import { Center } from "@astryxdesign/core/Center";
import {
  CommandPalette,
  CommandPaletteInput,
  useCommandPaletteContext,
} from "@astryxdesign/core/CommandPalette";
import { useHotkeys } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import {
  SideNav,
  SideNavHeading,
  SideNavItem,
  SideNavSection,
  useSideNavCollapse,
} from "@astryxdesign/core/SideNav";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import {
  createStaticSource,
  type SearchableItem,
  type SearchSource,
} from "@astryxdesign/core/Typeahead";
import { icons } from "../components/icons.ts";
import { providerName } from "../components/keyFamilies.ts";
import { providerIcon } from "../components/ProviderIcon.tsx";
import { accountsHref, findAccounts, rowId } from "../lib/accountRows.ts";
import { credName, provider as providerOf } from "../lib/credentials.ts";
import { useAttentionCount } from "./useAttention.ts";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";
import { BrandIcon } from "./Brand.tsx";
import { useConnectAccount } from "./connectEntry.ts";
import { PageWarning } from "./Notices.tsx";
import { ColorModeToggle, LanguageMenu } from "./PreferenceMenus.tsx";
import { usePreferences } from "./preferences.ts";
import { QueryBoundary } from "./QueryBoundary.tsx";
import { hrefOf, navItemOf, navSections, routes, type NavItem } from "./routes.ts";
import { credentialsQuery } from "./serverQueries.ts";
import { ServerUnreachable } from "./ServerUnreachable.tsx";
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

/**
 * The palette's own query field. Astryx 0.7.11 highlights no result after a search, so Enter did
 * nothing: the first result is highlighted while none is.
 */
function PaletteInput() {
  const palette = useCommandPaletteContext();
  useEffect(() => {
    if (palette && palette.highlightedIndex < 0 && palette.selectableItems.length)
      palette.setHighlightedIndex(0);
  }, [palette]);
  return <CommandPaletteInput xstyle={styles.paletteInput as StyleXStyles} />;
}

const styles = stylex.create({
  // The palette's one field always holds the focus, and the library draws its ring with square
  // corners there, only after a key press. StyleX's own type does not know custom properties.
  paletteInput: { "--focus-outline-style": "none" },
});

/** `id` is the address it opens, or the name of a dialog; `provider` is set for an account. */
type PaletteItem = SearchableItem<{ group: string; provider?: string }>;

/** The accounts a search finds, from the cached list; it is read here only when there is none. */
async function accountResults(client: QueryClient, search: string): Promise<PaletteItem[]> {
  // The pages are still found when the accounts cannot be read.
  const list = await client.ensureQueryData(credentialsQuery).catch(() => undefined);
  return findAccounts(list?.credentials ?? [], search).map((account) => {
    const provider = providerOf(account);
    return {
      id: accountsHref({ provider, open: rowId(account) }),
      label: credName(account),
      auxiliaryData: { group: t("app.palette.accounts"), provider },
    };
  });
}

const paletteItem = ({ label, auxiliaryData }: PaletteItem) =>
  auxiliaryData?.provider ? (
    <HStack gap={2} vAlign="center">
      <Icon icon={providerIcon(auxiliaryData.provider)} size="sm" />
      <Text maxLines={1}>{label}</Text>
      <Text type="supporting" color="secondary">
        {providerName(auxiliaryData.provider)}
      </Text>
    </HStack>
  ) : (
    label
  );

/**
 * "Go to page", opened with Ctrl/Cmd+K on every page: the side nav's pages, then the dialogs, which
 * open over the page shown, then the accounts whose name is searched for.
 */
function GoToPage() {
  const [isOpen, setOpen] = useState(false);
  const client = useQueryClient();
  const { locale } = usePreferences();
  const connect = useConnectAccount();
  const openSettings = useOpenSettings();
  // The titles come from the catalog, so the list is rebuilt when the language changes.
  const source = useMemo((): SearchSource<PaletteItem> => {
    const pages = createStaticSource<PaletteItem>([
      ...navSections.flatMap((section) =>
        section.items.map((item) => ({
          id: hrefOf(item),
          label: item.title(),
          auxiliaryData: { group: section.title?.() ?? t("app.palette.pages") },
        })),
      ),
      ...[
        { id: "connect", label: t("accounts.page.add") },
        { id: "#clients?open=use", label: t("app.nav.use") },
        { id: "settings", label: t("app.settings.title") },
      ].map((d) => ({ ...d, auxiliaryData: { group: t("app.palette.actions") } })),
    ]);
    return {
      bootstrap: () => pages.bootstrap(),
      search: async (text) => [
        ...(await pages.search(text)),
        ...(await accountResults(client, text)),
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- locale changes what t() returns
  }, [client, locale]);
  useHotkeys([{ keys: "mod+k", onPress: () => setOpen(true), allowInInputs: true }]);
  return (
    <CommandPalette
      isOpen={isOpen}
      onOpenChange={setOpen}
      searchSource={source}
      input={<PaletteInput />}
      renderItem={paletteItem}
      label={t("app.palette.label")}
      emptySearchText={t("app.palette.empty")}
      onValueChange={(id) => {
        setOpen(false);
        if (id === "connect") connect();
        else if (id === "settings") openSettings();
        else location.hash = id;
      }}
    />
  );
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

function PageNav({ current }: { current: NavItem }) {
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
      footerIcons={
        <>
          <LanguageMenu size="sm" alignment="start" />
          <ColorModeToggle size="sm" />
        </>
      }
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
        {open === "settings" && <SettingsDialog onClose={() => close("section", "key")} />}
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
    <AlertDialog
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
  const Page = route.page;

  return (
    <AppShell contentPadding={0} sideNav={<PageNav current={current} />}>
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
      <GoToPage />
      <DiscardChanges />
    </AppShell>
  );
}
