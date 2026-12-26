// "Go to page", opened with Ctrl/Cmd+K or by the side nav's Search on every page: the side nav's
// pages, then what can be started from anywhere, then the settings, models and accounts whose name
// is searched for.
import { useEffect, useMemo } from "react";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  CommandPalette,
  CommandPaletteFooter,
  CommandPaletteInput,
  useCommandPaletteContext,
} from "@astryxdesign/core/CommandPalette";
import { useHotkeys, useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { Kbd } from "@astryxdesign/core/Kbd";
import { HStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { createStaticSource, type SearchSource } from "@astryxdesign/core/Typeahead";
import { useIsPresent } from "../components/useIsPresent.ts";
import { icons } from "../components/icons.ts";
import { providerName } from "../components/keyFamilies.ts";
import { providerIcon } from "../components/ProviderIcon.tsx";
import { accountsHref, findAccounts, rowId } from "../lib/accountRows.ts";
import { credName, provider as providerOf } from "../lib/credentials.ts";
import { t } from "../lib/i18n.ts";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";
import { dialogOf, modelItems, settingItems, type PaletteItem } from "./palette.ts";
import { usePreferences } from "./preferences.ts";
import { hrefOf, navSections } from "./routes.ts";
import { credentialsQuery } from "./serverQueries.ts";
import { useHashParams } from "./useHashRoute.ts";

const styles = stylex.create({
  // The palette's one field always holds the focus, and the library draws its ring with square
  // corners there, only after a key press. StyleX's own type does not know custom properties.
  paletteInput: { "--focus-outline-style": "none" },
});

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

/** The keys that work outside the palette too, beside those that work in it. */
function PaletteKeys() {
  const keys = [
    ["enter", t("app.palette.keyOpen")],
    ["escape", t("app.palette.keyClose")],
    ["/", t("app.palette.keySearch")],
    ["mod+s", t("app.palette.keySave")],
  ] as const;
  return (
    <CommandPaletteFooter>
      <HStack gap={4} wrap="wrap">
        {keys.map(([key, label]) => (
          <HStack key={key} gap={1} vAlign="center">
            <Kbd keys={key} />
            <Text type={roles.textType.nested}>{label}</Text>
          </HStack>
        ))}
      </HStack>
    </CommandPaletteFooter>
  );
}

/** The pages, and what can be started from anywhere. */
function pageItems(): PaletteItem[] {
  const actions = [
    { id: "?open=connect", label: t("accounts.page.add"), icon: icons.add },
    // The step where a key is typed, which starts at the provider that needs its address too.
    {
      id: "?open=connect&connect=openai-compatibility",
      label: t("app.palette.addApiKey"),
      icon: icons.add,
    },
    { id: "#clients?open=add", label: t("app.palette.addClientKey"), icon: icons.add },
    { id: "#models?open=alias", label: t("models.page.add"), icon: icons.add },
    { id: "#models?view=payload&open=add", label: t("payload.page.add"), icon: icons.add },
    { id: "#clients?open=use", label: t("app.nav.use"), icon: icons.keys },
    { id: "?open=settings", label: t("app.settings.title"), icon: icons.settings },
  ];
  return [
    ...navSections.flatMap((section) =>
      section.items.map((item) => ({
        id: hrefOf(item),
        label: item.title(),
        auxiliaryData: { group: t("app.palette.pages"), icon: item.icon },
      })),
    ),
    ...actions.map(({ icon, ...item }) => ({
      ...item,
      auxiliaryData: { group: t("app.palette.actions"), icon },
    })),
  ];
}

/** The accounts a search finds, from the cached list; it is read here only when there is none. */
async function accountResults(client: QueryClient, search: string): Promise<PaletteItem[]> {
  // The rest is still found when the accounts cannot be read.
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

/** The code that lists settings and models. */
const paletteLists = () => import("./paletteLists.ts").catch(() => undefined);

async function settingResults(search: string): Promise<PaletteItem[]> {
  const names = (await paletteLists())?.settingNames() ?? [];
  return settingItems(names, search, t("app.palette.settings"), icons.settings);
}

async function modelResults(client: QueryClient, search: string): Promise<PaletteItem[]> {
  const names = (await (await paletteLists())?.modelNames(client)) ?? [];
  return modelItems(names, search, t("app.palette.models"));
}

function paletteItem({ label, auxiliaryData: { icon, provider } = { group: "" } }: PaletteItem) {
  const mark = provider ? providerIcon(provider) : icon;
  return (
    <HStack gap={2} vAlign="center">
      {mark && <Icon icon={mark} size="sm" />}
      <Text>{label}</Text>
      {provider && (
        <Text type="supporting" color="secondary">
          {providerName(provider)}
        </Text>
      )}
    </HStack>
  );
}

/** The pages at once, then what has to be looked up; nothing is read before two characters. */
function useSource(): SearchSource<PaletteItem> {
  const client = useQueryClient();
  const { locale } = usePreferences();
  // The titles come from the catalog, so the list is rebuilt when the language changes.
  return useMemo((): SearchSource<PaletteItem> => {
    const pages = createStaticSource<PaletteItem>(pageItems());
    return {
      bootstrap: () => pages.bootstrap(),
      search: async (text, context) => {
        const found = await pages.search(text);
        if (text.trim().length < 2) return found;
        // Each kind shows as soon as it is there: a slow list does not hold back the others.
        const kinds: PaletteItem[][] = [found];
        const all = () => kinds.flat();
        context?.update(all());
        const looksUp = [
          settingResults(text),
          modelResults(client, text),
          accountResults(client, text),
        ];
        await Promise.all(
          looksUp.map(async (kind, i) => {
            kinds[i + 1] = await kind;
            context?.update(all());
          }),
        );
        return all();
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- locale changes what t() returns
  }, [client, locale]);
}

export function GoToPage({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  const source = useSource();
  const [, setParams] = useHashParams();
  const isTouch = useMediaQuery(layout.touch);
  useHotkeys([{ keys: "mod+k", onPress: () => onOpenChange(true), allowInInputs: true }]);
  const isPresent = useIsPresent(isOpen);
  if (!isPresent) return null;
  return (
    <CommandPalette
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      searchSource={source}
      input={<PaletteInput />}
      footer={isTouch ? null : <PaletteKeys />}
      renderItem={paletteItem}
      label={t("app.palette.label")}
      emptySearchText={t("app.palette.empty")}
      onValueChange={(id) => {
        onOpenChange(false);
        const dialog = dialogOf(id);
        if (dialog) setParams(dialog, "push");
        else location.hash = id;
      }}
    />
  );
}
