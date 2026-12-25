import { Languages, SunMoon } from "lucide-react";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { isLocale, localeName, locales, t } from "../../lib/i18n.ts";
import { usePreferences, type ThemeMode } from "../preferences.ts";
import { SettingsCard, SettingsRow } from "./SettingsRows.tsx";

const MODES: { value: ThemeMode; label: () => string }[] = [
  { value: "system", label: () => t("app.settings.modeSystem") },
  { value: "light", label: () => t("app.settings.modeLight") },
  { value: "dark", label: () => t("app.settings.modeDark") },
];

const isMode = (value: string): value is ThemeMode => MODES.some((m) => m.value === value);

export function AppearancePanel() {
  const { mode, setMode, locale, setLocale } = usePreferences();
  return (
    <SettingsCard>
      <SettingsRow
        title={t("app.settings.mode")}
        icon={SunMoon}
        control={
          <SegmentedControl
            label={t("app.settings.mode")}
            size="sm"
            value={mode}
            onChange={(value) => isMode(value) && setMode(value)}
          >
            {MODES.map((m) => (
              <SegmentedControlItem key={m.value} value={m.value} label={m.label()} />
            ))}
          </SegmentedControl>
        }
      />
      <SettingsRow
        title={t("app.locale.label")}
        icon={Languages}
        control={
          <SegmentedControl
            label={t("app.locale.label")}
            size="sm"
            value={locale}
            onChange={(value) => isLocale(value) && setLocale(value)}
          >
            {locales.map((l) => (
              <SegmentedControlItem key={l} value={l} label={localeName(l)} />
            ))}
          </SegmentedControl>
        }
      />
    </SettingsCard>
  );
}
