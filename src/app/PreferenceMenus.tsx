import { Moon, Sun } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/Layout";
import { icons } from "../components/icons.ts";
import { isLocale, localeName, locales, t } from "../lib/i18n.ts";
import { usePreferences } from "./preferences.ts";
import { layout } from "../themes/site/layout.ts";

/**
 * Flips light and dark relative to what is shown; until the first press the page follows the system.
 */
export function ColorModeToggle({ size = "md" }: { size?: "sm" | "md" }) {
  const { mode, setMode } = usePreferences();
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const isDark = mode === "dark" || (mode === "system" && prefersDark);
  const label = isDark ? t("app.theme.toLight") : t("app.theme.toDark");
  return (
    <IconButton
      label={label}
      tooltip={label}
      variant="ghost"
      size={size}
      icon={<Icon icon={isDark ? Sun : Moon} size={size} />}
      onClick={() => setMode(isDark ? "light" : "dark")}
    />
  );
}

function LanguageOptions() {
  const { locale, setLocale } = usePreferences();
  return (
    <DropdownMenuRadioGroup
      label={t("app.locale.label")}
      value={locale}
      onChange={(value) => isLocale(value) && setLocale(value)}
    >
      {locales.map((l) => (
        <DropdownMenuRadioItem key={l} value={l} label={localeName(l)} />
      ))}
    </DropdownMenuRadioGroup>
  );
}

export function LanguageMenu({
  size = "md",
  alignment = "end",
}: {
  size?: "sm" | "md";
  alignment?: "start" | "end";
}) {
  const label = t("app.locale.label");
  return (
    <DropdownMenu
      menuMaxHeight={layout.menuMaxHeight}
      button={{
        label,
        tooltip: label,
        icon: <Icon icon={icons.language} size={size} />,
        isIconOnly: true,
        variant: "ghost",
        size,
      }}
      hasChevron={false}
      alignment={alignment}
    >
      <LanguageOptions />
    </DropdownMenu>
  );
}

export function PreferenceMenus() {
  return (
    <HStack gap={1} vAlign="center">
      <LanguageMenu size="sm" />
      <ColorModeToggle size="sm" />
    </HStack>
  );
}
