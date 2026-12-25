import { Moon } from "lucide-react";
import { Selector } from "@astryxdesign/core/Selector";
import { icons } from "../../components/icons.ts";
import { isLocale, localeName, locales, t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { usePreferences, type ThemeMode } from "../preferences.ts";
import type { SettingsGroup } from "./SettingsRows.tsx";

const modes: Record<ThemeMode, () => string> = {
  system: () => t("app.settings.modeSystem"),
  light: () => t("app.settings.modeLight"),
  dark: () => t("app.settings.modeDark"),
};

/** The language and the colour mode, which apply at once and to this browser only. */
export function useAppearance(): SettingsGroup[] {
  const { mode, setMode, locale, setLocale } = usePreferences();
  return [
    {
      title: t("app.settings.display"),
      entries: [
        {
          id: "language",
          title: t("app.locale.label"),
          icon: icons.language,
          control: (
            <Selector
              label={t("app.locale.label")}
              isLabelHidden
              width={layout.shortControlWidth}
              value={locale}
              options={locales.map((l) => ({ value: l, label: localeName(l) }))}
              onChange={(value) => isLocale(value) && setLocale(value)}
            />
          ),
        },
        {
          id: "mode",
          title: t("app.settings.mode"),
          icon: Moon,
          control: (
            <Selector
              label={t("app.settings.mode")}
              isLabelHidden
              width={layout.shortControlWidth}
              value={mode}
              options={Object.entries(modes).map(([value, name]) => ({ value, label: name() }))}
              onChange={(value) => setMode(value as ThemeMode)}
            />
          ),
        },
      ],
    },
  ];
}
