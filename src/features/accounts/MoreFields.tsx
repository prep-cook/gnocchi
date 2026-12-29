// The settings of an account that the list leaves out, folded under one part.
import { useState } from "react";
import { Undo2 } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useServedModelNames } from "../../app/useServedModelNames.ts";
import { icons } from "../../components/icons.ts";
import { LineSkeleton } from "../../components/LineSkeleton.tsx";
import { ModelsField } from "../../components/ModelsField.tsx";
import { ProxyField } from "../../components/ProxyField.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import {
  headerNames,
  isHalf,
  type FieldError,
  type FieldValues,
  type NewHeader,
  type Own,
  type OwnField,
} from "./rows.ts";

type Props = {
  values: FieldValues;
  /** Absent until the account's settings are read. */
  own: Own | undefined;
  read: { error: unknown; retry: () => void };
  error: FieldError | undefined;
  /** Something is stored or typed here, so the part stands open. */
  hasValue: boolean;
  set: (changes: Partial<FieldValues>) => void;
};
type Parts = Pick<Props, "values" | "error" | "set"> & { own: Own };

const status = (message: string | undefined) =>
  message ? { type: "error" as const, message } : undefined;
const refusal = (error: FieldError | undefined, field: OwnField) =>
  error?.field === field ? error.message : undefined;
/** The refusal of the header `name`, or of the headers as a whole. */
const headerRefusal = (error: FieldError | undefined, name: string) =>
  error?.header === undefined || error.header === name ? refusal(error, "headers") : undefined;

/** A stored header: its value is not shown, so a new one is typed over it or it is removed. */
function StoredHeader({ name, values, error, set }: Parts & { name: string }) {
  const value = values.headers[name];
  const isRemoved = value === "";
  const put = (next: string | undefined) => {
    const rest = Object.entries(values.headers).filter(([other]) => other !== name);
    set({ headers: Object.fromEntries(next === undefined ? rest : [...rest, [name, next]]) });
  };
  const label = isRemoved
    ? t("accounts.own.headerKeep", { name })
    : t("accounts.own.headerRemove", { name });
  return (
    <HStack gap={2} vAlign="end">
      <StackItem size="fill">
        <TextInput
          label={name}
          placeholder={isRemoved ? t("accounts.own.removed") : t("accounts.own.unchanged")}
          value={value ?? ""}
          onChange={(next) => put(next.trim() ? next : undefined)}
          autoComplete="off"
          status={status(value === undefined ? undefined : headerRefusal(error, name))}
        />
      </StackItem>
      <IconButton
        label={label}
        tooltip={label}
        variant="ghost"
        icon={<Icon icon={isRemoved ? Undo2 : icons.delete} />}
        onClick={() => put(isRemoved ? undefined : "")}
      />
    </HStack>
  );
}

function AddedHeader({ row, values, error, set }: Parts & { row: NewHeader }) {
  const change = (changes: Partial<NewHeader>) =>
    set({ added: values.added.map((h) => (h === row ? { ...h, ...changes } : h)) });
  const incomplete =
    error?.field === "headers" && isHalf(row) ? t("accounts.own.headerIncomplete") : undefined;
  const name = row.name.trim();
  const label = t("accounts.own.headerRemove", { name }).trim();
  return (
    <HStack gap={2} vAlign="end" role="group" aria-label={name || t("accounts.own.headerAdd")}>
      <StackItem size="fill">
        <TextInput
          label={t("accounts.own.headerName")}
          value={row.name}
          onChange={(next) => change({ name: next })}
          autoComplete="off"
        />
      </StackItem>
      <StackItem size="fill">
        <TextInput
          label={t("accounts.own.headerValue")}
          value={row.value}
          onChange={(value) => change({ value })}
          autoComplete="off"
          status={status(incomplete ?? headerRefusal(error, name))}
        />
      </StackItem>
      <IconButton
        label={label}
        tooltip={label}
        variant="ghost"
        icon={<Icon icon={icons.delete} />}
        onClick={() => set({ added: values.added.filter((h) => h !== row) })}
      />
    </HStack>
  );
}

function HeaderFields(props: Parts) {
  const { values, own, set } = props;
  const add = () => {
    const row = 1 + Math.max(0, ...values.added.map((h) => h.row));
    set({ added: [...values.added, { row, name: "", value: "" }] });
  };
  return (
    <VStack gap={2}>
      <VStack gap={1}>
        <Text type={roles.textType.label}>{t("accounts.own.headers")}</Text>
        <Text type={roles.textType.supporting} color="secondary">
          {t("accounts.own.headersHint")}
        </Text>
      </VStack>
      {headerNames(own, values).map((name) => (
        <StoredHeader key={name} name={name} {...props} />
      ))}
      {values.added.map((row) => (
        <AddedHeader key={row.row} row={row} {...props} />
      ))}
      <HStack>
        <Button
          label={t("accounts.own.headerAdd")}
          variant="secondary"
          icon={<Icon icon={icons.add} />}
          onClick={add}
        />
      </HStack>
    </VStack>
  );
}

function Loaded(props: Parts) {
  const { values, own, error, set } = props;
  const served = useServedModelNames();
  return (
    <>
      <ProxyField
        fields={values.proxy}
        was={own.proxy}
        onChange={(proxy) => set({ proxy })}
        hint={t("app.proxy.hint")}
        isChecked={error?.field === "proxy"}
        refusal={refusal(error, "proxy")}
      />
      <TextInput
        label={t("providers.edit.prefix")}
        description={t("accounts.own.prefixHint")}
        value={values.prefix}
        onChange={(prefix) => set({ prefix })}
        autoComplete="off"
        status={status(refusal(error, "prefix"))}
      />
      <HeaderFields {...props} />
      <ModelsField
        label={t("accounts.own.excluded")}
        description={t("accounts.own.excludedHint")}
        served={served}
        models={values.excluded}
        onChange={(excluded) => set({ excluded })}
        status={status(refusal(error, "excluded"))}
      />
    </>
  );
}

export function MoreFields({ values, own, read, error, hasValue, set }: Props) {
  const [toggled, setToggled] = useState<boolean>();
  const body = () => {
    if (read.error)
      return <ReadError error={read.error} what={t("accounts.own.what")} retry={read.retry} />;
    if (!own) return [0, 1, 2].map((i) => <LineSkeleton key={i} role="body" index={i} />);
    return <Loaded values={values} own={own} error={error} set={set} />;
  };
  return (
    <Collapsible
      // A field that says why it was not saved is never folded away.
      isOpen={!!error || (toggled ?? hasValue)}
      onOpenChange={setToggled}
      trigger={<Text weight={roles.textWeight.emphasis}>{t("accounts.own.more")}</Text>}
    >
      <VStack gap={3} paddingBlockStart={3}>
        {body()}
      </VStack>
    </Collapsible>
  );
}
