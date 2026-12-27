import { useState } from "react";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { FormDialog } from "../../components/FormDialog.tsx";
import { ModelField, ModelsField } from "../../components/ModelsField.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import {
  aliasChannels,
  aliasProblems,
  aliasStart,
  channels,
  isChannel,
  retarget,
  takesAlias,
  type Alias,
  type AliasProblems,
  type AliasTarget,
  type Channel,
} from "./modelConfig.ts";
import { useCatalogs } from "./queries.ts";

export type DialogStart = { channel: Channel; model?: string };

const problem = (message: string | undefined) =>
  message ? ({ type: "error", message } as const) : undefined;

const aliasMessage = (code: AliasProblems["alias"]) => {
  if (code === "required") return t("models.add.aliasRequired");
  if (code === "duplicate") return t("models.add.duplicate");
  if (code === "same") return t("models.add.same");
};

/** The model names of one provider, which are all that its aliases and exclusions can name. */
function useCatalogNames(channel: Channel) {
  const [catalog] = useCatalogs([channel]);
  return catalog?.data?.map((model) => model.id) ?? [];
}

/** The provider a rule is written to: aliases and exclusions are kept per provider. */
function ProviderField({
  value,
  options,
  onChange,
  blocked,
}: {
  value: Channel;
  options: readonly Channel[];
  onChange: (channel: Channel) => void;
  /** The providers a rule would not work for, and why: at the option and at the field. */
  blocked: { has: (channel: Channel) => boolean; option: string; field: string };
}) {
  return (
    <Selector
      label={t("models.col.family")}
      value={value}
      hasSearch
      options={options.map((id) => ({
        value: id,
        label: label(id),
        icon: providerIcon(id),
        ...(blocked.has(id) && { disabled: true, description: blocked.option }),
      }))}
      status={blocked.has(value) ? problem(blocked.field) : undefined}
      onChange={(next) => isChannel(next) && onChange(next)}
    />
  );
}

/** An alias works only where an account is signed in; anywhere while that is unknown. */
const withoutAccount = (usable: ReadonlySet<string> | undefined) => ({
  has: (channel: Channel) => !!usable && !usable.has(channel),
  option: t("models.add.noAccount"),
  field: t("models.add.noAccountAlias"),
});

/** The add-alias form. Mounted only while open, so every opening starts from `start`. */
export function AliasDialog({
  start,
  usable,
  isLoadingAccounts,
  aliasesOf,
  busy,
  add,
  onClose,
}: {
  start: DialogStart;
  /** The providers with a signed-in account; undefined while the accounts are not read. */
  usable: ReadonlySet<string> | undefined;
  /** The accounts are on their way: nothing is saved before they tell where a rule works. */
  isLoadingAccounts: boolean;
  aliasesOf: (channel: Channel) => Alias[];
  busy: boolean;
  /** Writes the new list; true when it was stored. */
  add: (channel: Channel, alias: Alias) => Promise<boolean>;
  onClose: () => void;
}) {
  const [target, setTarget] = useState<AliasTarget>({ model: start.model ?? "" });
  const { model } = target;
  const channel = target.channel ?? aliasStart(start, usable);
  const [alias, setAlias] = useState("");
  const [problems, setProblems] = useState<AliasProblems>({});
  const names = useCatalogNames(channel);
  const submit = async () => {
    if (!takesAlias(channel, usable, isLoadingAccounts)) return;
    const name = model.trim();
    const found = aliasProblems(name, alias.trim(), aliasesOf(channel));
    setProblems(found);
    if (found.name || found.alias) return;
    if (await add(channel, { name, alias: alias.trim() })) onClose();
  };
  return (
    <FormDialog
      title={t("models.add.title")}
      submitLabel={t("models.add.submit")}
      busy={busy}
      isSubmitWaiting={isLoadingAccounts}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <FormLayout>
        <ProviderField
          value={channel}
          options={aliasChannels}
          onChange={(next) => {
            setTarget((was) => retarget(was, channel, { channel: next }));
            setProblems({});
          }}
          blocked={withoutAccount(usable)}
        />
        <ModelField
          label={t("models.col.model")}
          served={names}
          model={model}
          onChange={(value) => {
            setTarget((was) => retarget(was, channel, { model: value }));
            setProblems((p) => ({ ...p, name: undefined }));
          }}
          status={problem(problems.name && t("models.add.modelRequired"))}
        />
        <TextInput
          label={t("models.add.alias")}
          placeholder={t("models.add.aliasPlaceholder")}
          value={alias}
          onChange={(value) => {
            setAlias(value);
            setProblems((p) => ({ ...p, alias: undefined }));
          }}
          onEnter={() => void submit()}
          status={problem(aliasMessage(problems.alias))}
        />
      </FormLayout>
    </FormDialog>
  );
}

/** The exclusion form: model IDs and `*` patterns. Mounted only while open. */
export function ExcludeDialog({
  start,
  canExclude,
  isExcluded,
  busy,
  exclude,
  onClose,
}: {
  start: DialogStart;
  /** False for a provider that has no list to write. */
  canExclude: (channel: Channel) => boolean;
  /** True when nothing is left to exclude. */
  isExcluded: (channel: Channel, pattern: string) => boolean;
  busy: boolean;
  /** Writes the new list; true when it was stored. */
  exclude: (channel: Channel, patterns: string[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const [channel, setChannel] = useState(start.channel);
  const [models, setModels] = useState(start.model ? [start.model] : []);
  const [error, setError] = useState("");
  const names = useCatalogNames(channel);
  const submit = async () => {
    if (!canExclude(channel)) return;
    // `**` matches what `*` does, and marks a key's list: see exclusions.ts.
    const patterns = [...new Set(models.map((name) => name.replace(/\*+/g, "*")))];
    if (!patterns.length) return setError(t("models.exclude.required"));
    if (patterns.every((pattern) => isExcluded(channel, pattern)))
      return setError(t("models.exclude.duplicate"));
    if (await exclude(channel, patterns)) onClose();
  };
  return (
    <FormDialog
      title={t("models.exclude.title")}
      submitLabel={t("models.exclude.submit")}
      busy={busy}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <FormLayout>
        <ProviderField
          value={channel}
          options={channels}
          onChange={(next) => {
            setChannel(next);
            setError("");
          }}
          blocked={{
            has: (id) => !canExclude(id),
            option: t("models.exclude.noKey"),
            field: t("models.exclude.noKeyRule"),
          }}
        />
        <ModelsField
          label={t("models.col.model")}
          description={t("models.exclude.hint")}
          placeholder={t("models.exclude.placeholder")}
          served={names}
          models={models}
          onChange={(next) => {
            setModels(next);
            setError("");
          }}
          status={problem(error)}
        />
      </FormLayout>
    </FormDialog>
  );
}
