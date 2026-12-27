// The field of every duration: a number and its unit, over the text the server reads.
import { useState, type ReactNode } from "react";
import { InputGroup, type InputGroupProps } from "@astryxdesign/core/InputGroup";
import { VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import {
  durationUnits,
  readDuration,
  writeDuration,
  type Duration,
  type DurationUnit,
} from "../lib/duration.ts";
import { t } from "../lib/i18n.ts";

const unitNames: Record<DurationUnit, () => string> = {
  hours: () => t("app.duration.hours"),
  minutes: () => t("app.duration.minutes"),
  seconds: () => t("app.duration.seconds"),
};

export function DurationField({
  label,
  value,
  width,
  onChange,
  otherwise,
  ...field
}: Pick<InputGroupProps, "label" | "isLabelHidden" | "status"> & {
  width: number;
  value: string;
  onChange: (value: string) => void;
  /** The field for a value that is not one number of one unit. */
  otherwise: ReactNode;
}) {
  // What is typed keeps its unit while its text says none, as with the number taken out.
  const [typed, setTyped] = useState<Duration | null>(null);
  const shown = typed && writeDuration(typed) === value ? typed : readDuration(value);
  if (!shown) return otherwise;
  const set = (changes: Partial<Duration>) => {
    const next = { ...shown, ...changes };
    setTyped(next);
    onChange(writeDuration(next));
  };
  return (
    <VStack width={width}>
      <InputGroup label={label} {...field}>
        <NumberInput
          label={label}
          isLabelHidden
          value={shown.count}
          // No min: the field would swap what was typed for the nearest value.
          isWheelEnabled={false}
          onChange={(count) => set({ count })}
          // Left empty, the library's field would show the old number again without a word.
          onBlur={(event) => {
            if (!event.target.value.trim()) set({ count: null });
          }}
        />
        <Selector
          label={t("app.duration.unit", { label })}
          isLabelHidden
          options={durationUnits.map((unit) => ({ value: unit, label: unitNames[unit]() }))}
          value={shown.unit}
          onChange={(unit) => set({ unit: unit as DurationUnit })}
        />
      </InputGroup>
    </VStack>
  );
}
