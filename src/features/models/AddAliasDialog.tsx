import { useMemo, useState } from "react";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Typeahead, createStaticSource, type SearchableItem } from "@astryxdesign/core/Typeahead";
import { FormDialog } from "../../components/FormDialog.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import {
  aliasProblems,
  aliasStart,
  channels,
  isChannel,
  newAlias,
  retarget,
  takesAlias,
  type Alias,
  type AliasProblems,
  type AliasTarget,
  type Channel,
} from "./modelConfig.ts";

const aliasMessage = (code: AliasProblems["alias"]) => {
  if (code === "required") return t("models.add.aliasRequired");
  if (code === "duplicate") return t("models.add.duplicate");
  if (code === "same") return t("models.add.same");
};

export const problem = (message: string | undefined) =>
  message ? ({ type: "error", message } as const) : undefined;

/** The family a rule is written to: aliases and exclusions are kept per family. */
export function FamilyField({
  value,
  onChange,
  description,
  usable,
}: {
  value: Channel;
  onChange: (channel: Channel) => void;
  description?: string;
  /** The families a rule would work for; every family when undefined. */
  usable?: ReadonlySet<string>;
}) {
  const unusable = (id: Channel) => !!usable && !usable.has(id);
  return (
    <Selector
      label={t("models.col.family")}
      description={description}
      value={value}
      options={channels.map((id) => ({
        value: id,
        label: label(id),
        icon: providerIcon(id),
        ...(unusable(id) && { disabled: true, description: t("models.add.noAccount") }),
      }))}
      status={unusable(value) ? problem(t("models.add.noAccountAlias")) : undefined}
      onChange={(next) => isChannel(next) && onChange(next)}
    />
  );
}

export type DialogStart = { channel: Channel; model?: string };

type AliasForm = {
  start: DialogStart;
  /** The families with a signed-in account; undefined while the accounts are not read. */
  usable: ReadonlySet<string> | undefined;
  /** The accounts are on their way: nothing is saved before they tell where a rule works. */
  isLoadingAccounts: boolean;
  aliasesOf: (channel: Channel) => Alias[];
  /** Writes the new list; true when it was stored. */
  add: (channel: Channel, alias: Alias) => Promise<boolean>;
  onClose: () => void;
};

function useAliasForm({ start, usable, isLoadingAccounts, aliasesOf, add, onClose }: AliasForm) {
  const [target, setTarget] = useState<AliasTarget>({
    picked: start.model ? { id: start.model, label: start.model } : null,
    typed: "",
    resets: 0,
  });
  const { picked, typed } = target;
  const channel = target.channel ?? aliasStart(start, usable);
  const [alias, setAlias] = useState("");
  const [keep, setKeep] = useState(false);
  const [problems, setProblems] = useState<AliasProblems>({});
  const submit = async () => {
    if (!takesAlias(channel, usable, isLoadingAccounts)) return;
    // A model the catalog does not list can still be aliased, as the legacy datalist allowed.
    const name = (picked?.id ?? typed).trim();
    const found = aliasProblems(name, alias.trim(), aliasesOf(channel));
    setProblems(found);
    if (found.name || found.alias) return;
    if (await add(channel, newAlias(name, alias.trim(), keep))) onClose();
  };
  return {
    channel,
    picked,
    resets: target.resets,
    alias,
    keep,
    problems,
    submit,
    setKeep,
    setTyped: (value: string) => setTarget((now) => retarget(now, channel, { typed: value })),
    setChannel: (next: Channel) => setTarget((now) => retarget(now, channel, { channel: next })),
    pick: (item: SearchableItem | null) => {
      setTarget((now) => retarget(now, channel, { picked: item }));
      setProblems((p) => ({ ...p, name: undefined }));
    },
    type: (value: string) => {
      setAlias(value);
      setProblems((p) => ({ ...p, alias: undefined }));
    },
  };
}

/** The add-alias form. Mounted only while open, so every opening starts from `start`. */
export function AddAliasDialog({
  modelsOf,
  busy,
  ...form
}: AliasForm & {
  /** A family's catalog IDs; empty when it is missing, so the field takes typed text. */
  modelsOf: (channel: Channel) => string[];
  busy: boolean;
}) {
  const f = useAliasForm(form);
  // By content: `modelsOf` answers a new array each render, and a replaced source drops the
  // filtered list and its highlight.
  const catalog = modelsOf(f.channel).join("\n");
  const source = useMemo(
    () => createStaticSource(catalog ? catalog.split("\n").map((id) => ({ id, label: id })) : []),
    [catalog],
  );
  const submit = f.submit;
  return (
    <FormDialog
      title={t("models.add.title")}
      submitLabel={t("models.add.submit")}
      busy={busy}
      isSubmitWaiting={form.isLoadingAccounts}
      onSubmit={() => void submit()}
      onClose={form.onClose}
    >
      <VStack gap={3}>
        <FamilyField
          value={f.channel}
          onChange={f.setChannel}
          description={t("models.add.accountsOnly")}
          usable={form.usable}
        />
        <Typeahead
          key={f.resets}
          label={t("models.add.upstream")}
          searchSource={source}
          value={f.picked}
          onChange={f.pick}
          onChangeQuery={f.setTyped}
          hasEntriesOnFocus
          debounceMs={0}
          status={problem(f.problems.name && t("models.add.upstreamRequired"))}
        />
        <TextInput
          label={t("models.add.alias")}
          value={f.alias}
          onChange={f.type}
          onEnter={() => void submit()}
          status={problem(aliasMessage(f.problems.alias))}
        />
        <CheckboxInput label={t("models.add.keep")} value={f.keep} onChange={f.setKeep} />
      </VStack>
    </FormDialog>
  );
}
