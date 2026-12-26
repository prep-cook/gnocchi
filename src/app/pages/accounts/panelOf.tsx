// The details of the row the address names, for the page's side panel or a phone's sheet.
import { AccountDetails } from "../../../features/accounts";
import { KeyDetails } from "../../../features/providers";
import { t } from "../../../lib/i18n.ts";
import type { AccountsState } from "./useAccountsPage.ts";
import type { CardsPage } from "./useCardsPage.ts";

export function panelOf(page: AccountsState, forCards: CardsPage) {
  const { open, openEntry, held, close, groups } = page;
  if (open && held)
    return {
      label: t("accounts.panel.label", { name: open.name }),
      content: (
        <AccountDetails
          key={open.id}
          {...forCards.propsOf(open)}
          now={page.now}
          held={held}
          onClose={close}
        />
      ),
      onClose: close,
    };
  if (!openEntry) return undefined;
  return {
    label: t("accounts.panel.label", { name: openEntry.name }),
    content: (
      <KeyDetails
        key={page.openId}
        entry={openEntry}
        isBusy={groups.isBusy}
        isToggling={groups.writes.toggling === openEntry.group["@id"]}
        press={groups.writes.press}
        onClose={close}
      />
    ),
    onClose: close,
  };
}
