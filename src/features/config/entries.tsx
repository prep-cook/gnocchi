// The server's settings as the rows of the settings dialog.
import { Button } from "@astryxdesign/core/Button";
import { icons } from "../../components/icons.ts";
import type { SettingsEntry, SettingsGroup } from "../../app/settings/SettingsRows.tsx";
import { hinted, jsonSections } from "../../i18n/config.ts";
import { t } from "../../lib/i18n.ts";
import { strategies, strategyHelp } from "../../lib/routing.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { ago, dateWords } from "../../lib/time.ts";
import { ExportButton, ImportButton } from "./Backup.tsx";
import { SetManagementKey } from "./ManagementKey.tsx";
import { SettingControl } from "./SettingControl.tsx";
import { sectionIcons, settingIcons } from "./settingIcons.ts";
import {
  cards,
  missingFiles,
  settingId,
  settingsOf,
  shown,
  type Group,
  type Setting,
} from "./settings.ts";
import type { SettingsDraft } from "./useSettingsDraft.ts";

type Hinted = (typeof hinted)[number];
const isHinted = (id: string): id is Hinted => (hinted as readonly string[]).includes(id);

/** What the chosen option does, or what to enter where the name alone does not say it. */
function hintOf(setting: Setting, value: unknown) {
  const id = settingId(setting);
  if (setting.kind === "choice") {
    const chosen = strategies.find((s) => s === (value ?? setting.fallback));
    return chosen && strategyHelp(chosen);
  }
  return isHinted(id) ? t(`config.hint.${id}`) : undefined;
}

function entryOf(setting: Setting, { config, values, set }: SettingsDraft): SettingsEntry {
  const id = settingId(setting);
  const value = config.data && shown(config.data, setting, values);
  return {
    id: setting.path,
    title: t(`config.label.${id}`),
    hint: hintOf(setting, value),
    icon: settingIcons[id],
    isTall: setting.kind === "text" && setting.format === "proxy",
    control: (
      <SettingControl
        setting={setting}
        value={value}
        stored={config.data && shown(config.data, setting, {})}
        isMissing={!!config.data && missingFiles(config.data, values).includes(setting)}
        onChange={(next) => set(setting.path, next)}
      />
    ),
  };
}

/** The management key has a form of its own: it is typed twice and saved by itself. */
const managementKeyEntry = ({ config, pending }: SettingsDraft): SettingsEntry => ({
  id: "management/secret-key",
  title: t("app.signIn.managementKey"),
  hint: t("config.secretKey.hint"),
  icon: icons.keys,
  control: <SetManagementKey config={config.data} hasUnsaved={pending.length > 0} />,
});

/** The price list in use, and why it could not be updated. */
function listWords({ data, error }: SettingsDraft["prices"]) {
  const what = t("config.prices.what");
  if (error) return `${t("app.read.failed", { what })} · ${errorText(error)}`;
  if (!data) return t("app.read.loading", { what });
  const { as_of, updated_at, error: failure } = data.list;
  const date = dateWords(as_of);
  const list = updated_at
    ? t("config.prices.list", { date, ago: ago(updated_at) })
    : t("config.prices.builtIn", { date });
  return failure ? `${t("config.prices.failed", { error: failure })} · ${list}` : list;
}

const priceListEntry = ({ prices }: SettingsDraft): SettingsEntry => ({
  id: "model-prices",
  title: t("config.prices.updated"),
  hint: listWords(prices),
  isLive: true,
  icon: prices.error || prices.data?.list.error ? icons.failed : icons.waiting,
  control: null,
});

export const settingsGroups = (group: Group, draft: SettingsDraft): SettingsGroup[] =>
  cards[group].map((card) => ({
    title: t(`config.card.${card}`),
    entries: [
      ...(card === "management" ? [managementKeyEntry(draft)] : []),
      ...settingsOf(card).map((setting) => entryOf(setting, draft)),
      ...(card === "prices" ? [priceListEntry(draft)] : []),
    ],
  }));

/** The configuration as a file. */
export const backupGroup = (): SettingsGroup => ({
  title: t("config.card.backup"),
  entries: [
    {
      id: "export",
      title: t("config.backup.exportTitle"),
      hint: t("config.backup.exportHint"),
      icon: icons.download,
      control: <ExportButton />,
    },
    {
      id: "import",
      title: t("config.backup.importTitle"),
      hint: t("config.backup.importHint"),
      icon: icons.upload,
      control: <ImportButton />,
    },
  ],
});

/** The config path of each part without controls. */
export const jsonPaths = {
  client: "client",
  multimedia: "multimedia",
  upstream: "upstream",
  models: "models",
  modelRouters: "model-routers",
  providerScope: "routing/providers",
  upstreamTimeouts: "requests/upstream-timeouts",
} as const;

/** The sections without controls, each opened as JSON by its config key. */
export const jsonGroups = (open: (key: string) => void): SettingsGroup[] => [
  {
    title: t("config.card.json"),
    entries: jsonSections.map((key) => ({
      id: key,
      title: t(`config.json.${key}`),
      hint: t(`config.jsonHint.${key}`),
      icon: sectionIcons[key],
      control: (
        <Button
          label={t("config.sections.editOf", { name: t(`config.json.${key}`) })}
          variant="secondary"
          onClick={() => open(jsonPaths[key])}
        >
          {t("config.sections.edit")}
        </Button>
      ),
    })),
  },
];
