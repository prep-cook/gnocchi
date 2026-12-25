import { t } from "../lib/i18n.ts";
import { editorHref } from "../lib/settingsHref.ts";

/**
 * The one way a page reaches the raw config of what it lists: a plain jump to that key's editor in
 * Settings › Advanced, as a secondary header action of PageFrame.
 * Editing lives only there, so the jump opens no entry of its own.
 */
export const settingsAction = (editorKey: string) => ({
  label: t("app.page.editInSettings"),
  href: editorHref(editorKey),
});
