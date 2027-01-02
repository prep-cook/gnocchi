// The rule form's fields: one line each, its path and what it is set to, and a way to take it out.
import { useRef } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { icons } from "../../components/icons.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import type { FieldLine, LineError } from "./rules.ts";
import { lineErrorWord } from "./words.ts";

function Line({
  line,
  index,
  hasValue,
  error,
  onChange,
  onRemove,
}: {
  line: FieldLine;
  index: number;
  hasValue: boolean;
  error: LineError | undefined;
  onChange: (change: Partial<FieldLine>) => void;
  /** Absent on the only line. */
  onRemove?: () => void;
}) {
  return (
    <VStack gap={1} width="100%">
      <HStack gap={2} vAlign="end" width="100%">
        <StackItem size="fill">
          <TextInput
            label={t("payload.add.path")}
            isLabelHidden={index > 0}
            placeholder={t("payload.add.pathExample")}
            hasSpellCheck={false}
            value={line.path}
            status={error && { type: "error" }}
            onChange={(path) => onChange({ path })}
          />
        </StackItem>
        {hasValue && (
          <StackItem size="fill">
            <TextInput
              label={t("payload.add.value")}
              isLabelHidden={index > 0}
              placeholder={t("payload.add.valueExample")}
              hasSpellCheck={false}
              value={line.value}
              onChange={(value) => onChange({ value })}
            />
          </StackItem>
        )}
        {onRemove && (
          <IconButton
            label={t("payload.add.removeField", { number: index + 1 })}
            variant="ghost"
            icon={<Icon icon="close" size="sm" />}
            onClick={onRemove}
          />
        )}
      </HStack>
      {/* Not in the path's own field, where it would push the value out of line. */}
      {error && <FieldStatus type="error" variant="detached" message={lineErrorWord(error)} />}
    </VStack>
  );
}

export function FieldLines({
  lines,
  hasValue,
  errors,
  onChange,
}: {
  lines: readonly FieldLine[];
  /** False for a rule that removes its fields. */
  hasValue: boolean;
  errors: ReadonlyMap<number, LineError>;
  onChange: (lines: FieldLine[]) => void;
}) {
  const addRef = useRef<HTMLButtonElement>(null);
  const remove = (id: number) => {
    onChange(lines.filter((line) => line.id !== id));
    // The pressed button goes with its line.
    addRef.current?.focus();
  };
  const nextId = Math.max(...lines.map((line) => line.id)) + 1;
  return (
    <VStack gap={2} hAlign="start">
      {lines.map((line, i) => (
        <Line
          key={line.id}
          line={line}
          index={i}
          hasValue={hasValue}
          error={errors.get(line.id)}
          onChange={(change) =>
            onChange(lines.map((other) => (other === line ? { ...line, ...change } : other)))
          }
          onRemove={lines.length > 1 ? () => remove(line.id) : undefined}
        />
      ))}
      {hasValue && (
        <Text type={roles.textType.supporting} color="secondary">
          {t("payload.add.valueHint")}
        </Text>
      )}
      <Button
        ref={addRef}
        label={t("payload.add.addField")}
        icon={<Icon icon={icons.add} size="sm" />}
        onClick={() => onChange([...lines, { id: nextId, path: "", value: "" }])}
      />
    </VStack>
  );
}
