import { Button } from "@astryxdesign/core/Button";
import { t } from "../lib/i18n.ts";
import { editorHref } from "../lib/settingsHref.ts";

/**
 * The one way a page reaches the raw config of what it lists: a plain jump to that key's editor in
 * Settings › Advanced, as a secondary header button before the page's primary action.
 * Editing lives only there, so the jump opens no entry of its own.
 */
export function SettingsLink({ editorKey }: { editorKey: string }) {
  return <Button label={t("app.page.editInSettings")} href={editorHref(editorKey)} />;
}
