// A number joined to its unit, over the one value that the two stand for.
import { useState, type ReactNode } from "react";
import { InputGroup, type InputGroupProps } from "@astryxdesign/core/InputGroup";
import { VStack } from "@astryxdesign/core/Layout";
import { NumberInput, type NumberInputProps } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { t } from "../lib/i18n.ts";

type Amount<Unit> = { count: number | null; unit: Unit };

export function UnitField<Value, Unit extends string>({
  label,
  value,
  units,
  read,
  write,
  width,
  onChange,
  otherwise,
  hasClear,
  placeholder,
  formatValue,
  onEntryErrorChange,
  ref,
  ...field
}: Pick<InputGroupProps, "label" | "isLabelHidden" | "status"> &
  Pick<
    NumberInputProps,
    "hasClear" | "placeholder" | "formatValue" | "onEntryErrorChange" | "ref"
  > & {
    value: Value;
    units: { value: Unit; label: string }[];
    /** Null for a value that is not one number of one unit. */
    read: (value: Value) => Amount<Unit> | null;
    write: (amount: Amount<Unit>) => Value;
    width: number | "100%";
    onChange: (value: Value) => void;
    /** The field for a value that `read` cannot show. */
    otherwise?: ReactNode;
  }) {
  // What is typed keeps its unit while the value says none, as with the number taken out.
  const [typed, setTyped] = useState<Amount<Unit> | null>(null);
  const shown = typed && write(typed) === value ? typed : read(value);
  if (!shown) return otherwise;
  const set = (changes: Partial<Amount<Unit>>) => {
    const next = { ...shown, ...changes };
    setTyped(next);
    onChange(write(next));
  };
  return (
    <VStack width={width}>
      <InputGroup label={label} {...field}>
        {/* The group's label is read before each one's own, which therefore only says which part
            it is. An empty one would leave the clear button without a name. */}
        <NumberInput
          ref={ref}
          label={t("app.duration.number")}
          isLabelHidden
          value={shown.count}
          // The group shows the message; the number says that it is the wrong part.
          status={field.status && { type: field.status.type }}
          hasClear={hasClear}
          placeholder={placeholder}
          formatValue={formatValue}
          // No min: the field would swap what was typed for the nearest value.
          isWheelEnabled={false}
          onEntryErrorChange={onEntryErrorChange}
          onChange={(count: number | null) => set({ count })}
          // Left empty, the library's field would show the old number again without a word.
          onBlur={(event) => {
            if (shown.count !== null && !event.target.value.trim()) set({ count: null });
          }}
        />
        <Selector
          label={t("app.duration.unit")}
          isLabelHidden
          options={units}
          value={shown.unit}
          onChange={(unit) => set({ unit: unit as Unit })}
        />
      </InputGroup>
    </VStack>
  );
}
