import { useState, type ReactNode } from "react";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { t } from "../../lib/i18n.ts";
import { strategyHelp, strategyName, type Strategy } from "../../lib/routing.ts";
import { layout } from "../../themes/site/layout.ts";
import { isValid, settingId, type Setting } from "./settings.ts";

/**
 * One row of a settings group, as the settings-sidebar template draws its rows: the name and what
 * it does at the start, the control at the end of the row (it wraps under the name where both do
 * not fit). `isStacked` puts a wide control (a choice list, a free-text field) under the name
 * instead, as the template's open row does, so it starts where the name does.
 */
export function Row({
  label,
  hint,
  note,
  isStacked = false,
  children,
}: {
  label: string;
  /** The label is a config key, set in the mono family (DESIGN.md "Text types"). */
  hint?: string;
  note?: string;
  isStacked?: boolean;
  children: ReactNode;
}) {
  const name = (
    <VStack gap={0}>
      <Text type="body" weight="semibold">
        {label}
      </Text>
      {hint && (
        <Text type="supporting" color="secondary">
          {hint}
        </Text>
      )}
      {note && (
        <Text type="supporting" color="secondary">
          {note}
        </Text>
      )}
    </VStack>
  );
  if (isStacked)
    return (
      <VStack gap={3} paddingBlock={4}>
        {name}
        {children}
      </VStack>
    );
  return (
    <HStack hAlign="between" vAlign="start" gap={4} paddingBlock={4} wrap="wrap">
      <StackItem size="fill">{name}</StackItem>
      {children}
    </HStack>
  );
}

/** Whether a setting's control is wide enough to sit under its name rather than beside it. */
export const isWide = (s: Setting) =>
  s.kind === "choice" || s.kind === "list" || (s.kind === "text" && s.format !== "duration");

/** What `setting` accepts, for a value it does not. */
function problemOf(setting: Setting) {
  if (setting.kind === "text")
    return setting.format === "proxy" ? t("config.row.proxy") : t("config.row.duration");
  if (setting.kind !== "number" || setting.min === undefined) return t("config.row.integer");
  const { min, max } = setting;
  return max === undefined ? t("config.row.atLeast", { min }) : t("config.row.range", { min, max });
}

const statusOf = (setting: Setting, value: unknown) =>
  isValid(setting, value) ? undefined : { type: "error" as const, message: problemOf(setting) };

const label = (s: Setting) => t(`config.label.${settingId(s)}`);

/** Typed text goes to the draft as it is; Save refuses a draft the server would not accept. */
function TextControl({
  setting,
  value,
  onChange,
}: {
  setting: Extract<Setting, { kind: "text" | "list" }>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const shown = Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : "";
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? shown;
  return (
    <TextInput
      label={label(setting)}
      isLabelHidden
      value={text}
      hasSpellCheck={false}
      width={
        setting.kind === "text" && setting.format === "duration"
          ? layout.shortControlWidth
          : undefined
      }
      status={statusOf(setting, value)}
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
export function Control({
  setting,
  value,
  onChange,
}: {
  setting: Setting;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const isLoading = value === undefined;
  if (setting.kind === "choice")
    return (
      <RadioList
        label={label(setting)}
        isLabelHidden
        value={typeof value === "string" ? value : ""}
        isDisabled={isLoading}
        aria-busy={isLoading}
        onChange={onChange}
      >
        {setting.options.map((option) => (
          <RadioListItem
            key={option}
            value={option}
            label={strategyName(option as Strategy)}
            description={strategyHelp(option as Strategy)}
          />
        ))}
      </RadioList>
    );
  // A control beside its name holds a short placeholder, so it stays on the name's line and the
  // row keeps its height when the control arrives; one under its name takes the full width.
  if (isLoading)
    return (
      <Skeleton
        width={isWide(setting) ? "100%" : layout.shortControlWidth}
        height="var(--size-element-md)"
      />
    );
  if (setting.kind === "switch")
    return (
      <Switch
        label={label(setting)}
        isLabelHidden
        value={value === true}
        onChange={(on) => onChange(on)}
      />
    );
  if (setting.kind === "number")
    return (
      <NumberInput
        label={label(setting)}
        isLabelHidden
        value={typeof value === "number" ? value : null}
        // No min, max or isIntegerOnly: the field would swap what was typed for the nearest value.
        status={statusOf(setting, value)}
        isWheelEnabled={false}
        width={layout.shortControlWidth}
        units={setting.units ? t(`config.unit.${setting.units}`) : undefined}
        onChange={onChange}
      />
    );
  return <TextControl setting={setting} value={value} onChange={onChange} />;
}
