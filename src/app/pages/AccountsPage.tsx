import * as stylex from "@stylexjs/stylex";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { icons } from "../../components/icons.ts";
import { isFamily, providerName } from "../../components/keyFamilies.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ProviderAccounts, ProviderGrid } from "../../features/accounts";
import { ProviderKeys } from "../../features/providers";
import { provider as providerOf } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { canConnect } from "../../lib/signInProviders.ts";
import { useCredentials } from "../serverQueries.ts";
import { useHashParams } from "../useHashRoute.ts";

const styles = stylex.create({
  // The arrow itself, not its button's padding, starts on the page's line.
  flush: { marginInlineStart: "calc(-1 * var(--spacing-2))" },
});

/** One provider's page: its accounts and its API keys, in tabs when it has both kinds. */
function ProviderPage({ provider }: { provider: string }) {
  const [params] = useHashParams();
  const credentials = useCredentials().data?.credentials;
  const hasAccounts =
    canConnect(provider) ||
    !isFamily(provider) ||
    !!credentials?.some((a) => providerOf(a) === provider);
  const hasKeys = isFamily(provider);
  const tab = hasKeys && (!hasAccounts || params.tab === "keys") ? "keys" : "accounts";
  const frame = {
    title: providerName(provider),
    start: (
      <>
        <IconButton
          label={t("accounts.page.back")}
          variant="ghost"
          href="#accounts"
          xstyle={styles.flush}
          icon={<Icon icon={icons.back} size="sm" />}
        />
        <Icon icon={providerIcon(provider)} size="md" />
      </>
    ),
    tabs: hasAccounts && hasKeys && (
      <TabList
        value={tab}
        onChange={(to) => {
          location.hash = `#accounts?provider=${provider}${to === "keys" ? "&tab=keys" : ""}`;
        }}
        hasDivider
      >
        <Tab
          value="accounts"
          label={t("app.nav.accounts")}
          icon={<Icon icon={icons.accounts} size="sm" />}
        />
        <Tab
          value="keys"
          label={t("accounts.page.keys")}
          icon={<Icon icon={icons.keys} size="sm" />}
        />
      </TabList>
    ),
  };
  return tab === "keys" && isFamily(provider) ? (
    <ProviderKeys key={provider} family={provider} {...frame} />
  ) : (
    <ProviderAccounts key={provider} provider={provider} {...frame} />
  );
}

/** The providers as cards, or the page of the one the address names. */
export default function AccountsPage() {
  const [{ provider }] = useHashParams();
  return provider ? <ProviderPage provider={provider} /> : <ProviderGrid />;
}
