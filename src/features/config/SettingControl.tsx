// The one control a setting takes, at one width beside its name.
import { useState } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import { DurationField } from "../../components/DurationField.tsx";
import { Bone } from "../../components/LineSkeleton.tsx";
import { ProxyField } from "../../components/ProxyField.tsx";
import { t } from "../../lib/i18n.ts";
import { isSameProxy, joinProxy, splitProxy, type ProxyFields } from "../../lib/proxyAddress.ts";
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
  /** What is saved, where `value` may be a draft. */
  stored: unknown;
  /** The field is empty, and another setting needs it. */
  isMissing: boolean;
  onChange: (value: unknown) => void;
};
type TextProps = Props<Extract<Setting, { kind: "text" | "list" }>>;

/** Typed text goes to the draft as it is; Save refuses a draft the server would not accept. */
function PlainText({ setting, value, isMissing, onChange }: Omit<TextProps, "stored">) {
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

type ProxyProps = { value: string; stored: string; onChange: (value: unknown) => void };

/** The draft holds the proxy as one URL, and this what of its fields is typed so far. */
function ProxyText({ value, stored, onChange }: ProxyProps) {
  const was = splitProxy(stored);
  const [typed, setTyped] = useState(was);
  const urlOf = (fields: ProxyFields) =>
    isSameProxy(fields, was) ? stored : joinProxy(fields, was);
  return (
    <VStack gap={2} width={layout.proxyControlWidth}>
      <ProxyField
        fields={urlOf(typed) === value ? typed : splitProxy(value)}
        was={was}
        isChecked
        onChange={(fields) => {
          setTyped(fields);
          onChange(urlOf(fields));
        }}
      />
    </VStack>
  );
}

function TextControl({ setting, value, stored, isMissing, onChange }: TextProps) {
  const format = setting.kind === "text" ? setting.format : undefined;
  if (format === "proxy")
    return <ProxyText value={String(value)} stored={String(stored)} onChange={onChange} />;
  const text = (
    <PlainText setting={setting} value={value} isMissing={isMissing} onChange={onChange} />
  );
  if (format !== "duration") return text;
  return (
    <DurationField
      label={t(`config.label.${settingId(setting)}`)}
      isLabelHidden
      value={typeof value === "string" ? value : ""}
      status={statusOf(setting, value)}
      width={layout.shortControlWidth}
      onChange={onChange}
      otherwise={text}
    />
  );
}

/** The control of `setting`; `value` is undefined while the config loads. */
export function SettingControl({ setting, ...props }: Props<Setting>) {
  const { value, onChange } = props;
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
  return <TextControl setting={setting} {...props} />;
}
