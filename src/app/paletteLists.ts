// The settings and the models "Go to page" searches. Loaded with the first search, so the shell does
// not carry them.
import type { QueryClient } from "@tanstack/react-query";
import { groupOf, settingId, settings } from "../features/config";
import { catalogQuery, channels } from "../features/models";
import { jsonSections } from "../i18n/config.ts";
import { t } from "../lib/i18n.ts";
import type { ModelName, SettingName } from "./palette.ts";

/** Every setting the dialog lists under a name, the server's first. */
export const settingNames = (): SettingName[] => [
  { id: "management/secret-key", section: "access", title: t("app.signIn.managementKey") },
  ...settings.map((setting) => ({
    id: setting.path,
    section: groupOf(setting),
    title: t(`config.label.${settingId(setting)}`),
  })),
  ...jsonSections.map((id) => ({ id, section: "advanced", title: t(`config.json.${id}`) })),
  { id: "language", section: "appearance", title: t("app.locale.label") },
  { id: "mode", section: "appearance", title: t("app.settings.mode") },
];

/** Every catalog's models, from the cache; a catalog is read here only when it is not in it. */
export async function modelNames(client: QueryClient): Promise<ModelName[]> {
  const lists = await Promise.all(
    channels.map(async (channel) => {
      // The other catalogs are still searched when one cannot be read.
      const models = await client.ensureQueryData(catalogQuery(channel)).catch(() => []);
      return models.map(({ id }) => ({ channel, id }));
    }),
  );
  return lists.flat();
}
