// The one control a setting takes, at one width beside its name.
import { useState } from "react";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import { DurationField } from "../../components/DurationField.tsx";
import { Bone } from "../../components/LineSkeleton.tsx";
import { t } from "../../lib/i18n.ts";
import { strategyName, type Strategy } from "../../lib/routing.ts";
import { layout } from "../../themes/site/layout.ts";
import { isValid, settingId, type Setting } from "./settings.ts";

const textProblems = {
  duration: () => t("config.row.duration"),
  proxy: () => t("config.row.proxy"),
  origin: () => t("config.row.origin"),
};

/** What `setting` accepts, for a value it does not. */
function problemOf(setting: Setting) {
  if (setting.kind === "text") return textProblems[setting.format ?? "duration"]();
  if (setting.kind !== "number" || setting.min === undefined) return t("config.row.integer");
  const { min, max } = setting;
  return max === undefined ? t("config.row.atLeast", { min }) : t("config.row.range", { min, max });
}

const statusOf = (setting: Setting, value: unknown) =>
  isValid(setting, value) ? undefined : { type: "error" as const, message: problemOf(setting) };

type Props<S> = {
  setting: S;
  value: unknown;
  /** The field is empty, and another setting needs it. */
  isMissing: boolean;
  onChange: (value: unknown) => void;
};

/** Typed text goes to the draft as it is; Save refuses a draft the server would not accept. */
function TextControl({
  setting,
  value,
  isMissing,
  onChange,
}: Props<Extract<Setting, { kind: "text" | "list" }>>) {
  const shown = Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : "";
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <TextInput
      label={t(`config.label.${settingId(setting)}`)}
      isLabelHidden
      placeholder={(setting.kind === "text" && setting.placeholder) || t("config.row.notSet")}
      value={typed ?? shown}
      hasSpellCheck={false}
      width={layout.shortControlWidth}
      status={
        isMissing
          ? { type: "error", message: t("config.row.fileRequired") }
          : statusOf(setting, value)
      }
      onChange={(next) => {
        setTyped(next);
        if (setting.kind === "list")
          onChange(
            next
              .split(",")
              .map((part) => part.trim())
              .filter(Boolean),
          );
        else onChange(next);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

/** The control of `setting`; `value` is undefined while the config loads. */
export function SettingControl({ setting, value, isMissing, onChange }: Props<Setting>) {
  const isSwitch = setting.kind === "switch";
  if (value === undefined)
    return (
      <Bone
        width={isSwitch ? layout.switchSkeleton.width : layout.shortControlWidth}
        height={isSwitch ? layout.switchSkeleton.height : layout.headerControl}
      />
    );
  const own = { label: t(`config.label.${settingId(setting)}`), isLabelHidden: true };
  if (isSwitch) return <Switch {...own} value={value === true} onChange={(on) => onChange(on)} />;
  if (setting.kind === "choice")
    return (
      <Selector
        {...own}
        width={layout.shortControlWidth}
        value={typeof value === "string" ? value : ""}
        options={setting.options.map((option) => ({
          value: option,
          label: strategyName(option as Strategy),
        }))}
        onChange={onChange}
      />
    );
  if (setting.kind === "number")
    return (
      <NumberInput
        {...own}
        value={typeof value === "number" ? value : null}
        // No min, max or isIntegerOnly: the field would swap what was typed for the nearest value.
        status={statusOf(setting, value)}
        isWheelEnabled={false}
        width={layout.shortControlWidth}
        units={setting.units ? t(`config.unit.${setting.units}`) : undefined}
        onChange={onChange}
      />
    );
  const text = (
    <TextControl setting={setting} value={value} isMissing={isMissing} onChange={onChange} />
  );
  if (setting.kind !== "text" || setting.format !== "duration") return text;
  return (
    <DurationField
      {...own}
      value={typeof value === "string" ? value : ""}
      status={statusOf(setting, value)}
      width={layout.shortControlWidth}
      onChange={onChange}
      otherwise={text}
    />
  );
}
