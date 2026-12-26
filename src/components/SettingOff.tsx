import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { useOpenSettings } from "../app/settingsEntry.ts";
import { icons } from "../components/icons.ts";
import { t } from "../lib/i18n.ts";

/** In place of data the server does not record: which setting is off, and the way to it. */
export function SettingOff({
  icon,
  title,
  headingLevel,
}: {
  icon: IconProps["icon"];
  title: string;
  headingLevel: 2 | 3;
}) {
  const openSettings = useOpenSettings();
  return (
    <EmptyState
      icon={<Icon icon={icon} size="lg" />}
      title={title}
      description={t("app.settingOff.description")}
      headingLevel={headingLevel}
      actions={
        <Button
          label={t("app.settingOff.open")}
          icon={<Icon icon={icons.settings} size="sm" />}
          onClick={() => openSettings("logs")}
        />
      }
    />
  );
}
