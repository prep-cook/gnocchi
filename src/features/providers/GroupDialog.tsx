import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useServedModelNames } from "../../app/useServedModelNames.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { icons } from "../../components/icons.ts";
import { KeyField } from "../../components/KeyField.tsx";
import { familyName } from "../../components/keyFamilies.ts";
import { ModelsField } from "../../components/ModelsField.tsx";
import { ProxyField } from "../../components/ProxyField.tsx";
import { TestButton, TestResult, useUpstreamKeyTest } from "../../components/UpstreamKeyTest.tsx";
import { t } from "../../lib/i18n.ts";
import type { Family, Group } from "../../lib/providerGroups.ts";
import { noProxy } from "../../lib/proxyAddress.ts";
import { joinHan } from "../../lib/words.ts";
import {
  addressHint,
  applyDraft,
  askedAddress,
  asksModels,
  draftErrors,
  needsAddress,
  draftOf,
  hasNewUrl,
  hiddenFields,
  MAX_WEIGHT,
  modelLines,
  newGroup,
  newKeyDraft,
  proxyOf,
  rebaseDraft,
  withShownModels,
  type DraftErrors,
  type GroupDraft,
  type KeyDraft,
} from "../../lib/groupDraft.ts";
import { addModels, testInput } from "../../lib/upstreamKey.ts";
import { GroupPriceFields } from "./GroupPrices.tsx";

const urlMessage = {
  required: () => t("providers.add.urlRequired"),
  invalid: () => t("providers.add.urlInvalid"),
};
const modelsMessage = {
  required: () => t("providers.add.modelsRequired"),
  invalid: () => t("providers.add.modelsInvalid"),
};
const secretMessage = {
  required: () => t("providers.add.keyRequired"),
  spaces: () => t("app.clientKey.spaces"),
  resend: () => t("providers.edit.keyResend"),
};

const status = (message?: string) => (message ? { type: "error" as const, message } : undefined);

type Form = {
  family: Family;
  compat: boolean;
  stored?: Group;
  draft: GroupDraft;
  errors: DraftErrors;
  hasModelField: boolean;
  areModelsRequired: boolean;
  onModelList: (hasList: boolean) => void;
  change: (changes: Partial<GroupDraft>) => void;
  submit: () => void;
};

function EndpointFields({ form, isNew }: { form: Form; isNew: boolean }) {
  const { compat, draft, errors, areModelsRequired, change, submit } = form;
  const isAddressRequired = compat || needsAddress(form.family);
  const served = useServedModelNames();
  return (
    <>
      <TextInput
        label={t("providers.add.name")}
        isRequired={isNew}
        hasAutoFocus
        value={draft.name}
        onChange={(name) => change({ name })}
        onEnter={submit}
        autoComplete="off"
        status={status(errors.name && t("providers.add.nameRequired"))}
      />
      <TextInput
        label={t("providers.add.baseUrl")}
        isRequired={isAddressRequired}
        isOptional={!isAddressRequired}
        type="url"
        placeholder={
          addressHint(form.family) ??
          (isAddressRequired ? t("providers.add.urlPlaceholder") : t("providers.add.urlDefault"))
        }
        value={draft.baseUrl}
        onChange={(baseUrl) => change({ baseUrl })}
        onEnter={submit}
        autoComplete="off"
        status={status(errors.baseUrl && urlMessage[errors.baseUrl]())}
      />
      {form.hasModelField && (
        <ModelsField
          label={t("providers.panel.models")}
          description={compat ? t("providers.add.modelsHint") : t("providers.edit.modelsHint")}
          isRequired={areModelsRequired}
          isOptional={!areModelsRequired}
          served={served}
          models={modelLines(draft.models)}
          onChange={(models) => change({ models: models.join("\n") })}
          status={status(errors.models && modelsMessage[errors.models]())}
        />
      )}
    </>
  );
}

/** A key field with its test; the listed models go into the model field, where the form has one. */
function TestedKeyField({
  form,
  index,
  label,
  onChange,
}: {
  form: Form;
  index: number;
  label: string;
  onChange: (secret: string) => void;
}) {
  const key = form.draft.keys[index];
  const failure = form.errors.keys?.[index].secret;
  const test = useUpstreamKeyTest(testInput(form, key), form.onModelList);
  const use = (models: string[]) => form.change({ models: addModels(form.draft.models, models) });
  return (
    <VStack gap={2}>
      <KeyField
        label={label}
        kind="new"
        hasAutoFocus={false}
        secret={key.secret}
        failure={failure ? secretMessage[failure]() : ""}
        onChange={onChange}
        submit={form.submit}
        action={<TestButton test={test} field={label} />}
      />
      <TestResult test={test} onUse={form.hasModelField ? use : undefined} />
    </VStack>
  );
}

/** One key of the edited group: a new value (empty keeps the stored one), its weight, Remove. */
function KeyRow({
  form,
  index,
  onChange,
  onRemove,
}: {
  form: Form;
  index: number;
  onChange: (changes: Partial<KeyDraft>) => void;
  onRemove: () => void;
}) {
  const key = form.draft.keys[index];
  const errors = form.errors.keys?.[index];
  const n = index + 1;
  return (
    <VStack gap={2}>
      <TestedKeyField
        form={form}
        index={index}
        label={key.id ? t("providers.edit.keyKept", { n }) : t("providers.edit.keyNew", { n })}
        onChange={(secret) => onChange({ secret })}
      />
      <HStack gap={2} vAlign="end" hAlign="between">
        <NumberInput
          label={t("providers.edit.weight", { n })}
          units={t("accounts.fields.weightUnit")}
          placeholder={t("accounts.fields.weightHint")}
          value={key.weight ? Number(key.weight) : null}
          isWheelEnabled={false}
          hasClear
          onChange={(weight: number | null) => onChange({ weight: String(weight ?? "") })}
          onEnter={form.submit}
          status={status(errors?.weight && t("providers.edit.weightInvalid", { max: MAX_WEIGHT }))}
        />
        <Button
          label={t("providers.edit.removeKey", { n })}
          variant="ghost"
          // A group without a key serves nothing; deleting the group is its own action.
          isDisabled={form.draft.keys.length === 1}
          onClick={onRemove}
        />
      </HStack>
    </VStack>
  );
}

function EditFields({ form }: { form: Form }) {
  const { draft, change } = form;
  return (
    <>
      <TextInput
        label={t("providers.edit.prefix")}
        description={t("providers.edit.prefixHint")}
        isOptional
        value={draft.prefix}
        onChange={(prefix) => change({ prefix })}
        onEnter={form.submit}
        autoComplete="off"
      />
      <ProxyField
        fields={draft.proxy ?? noProxy}
        was={proxyOf(form.stored)}
        onChange={(proxy) => change({ proxy })}
        hint={t("app.proxy.hint")}
        isMoved={hasNewUrl(draft, form.stored)}
        isChecked={!!form.errors.proxy}
        submit={form.submit}
      />
      {hiddenFields(draft, form.stored).map(({ path, name, key }) => (
        <KeyField
          key={path}
          label={
            key === undefined
              ? t("providers.edit.hidden", { name })
              : t("providers.edit.keyHidden", { name, n: key + 1 })
          }
          kind="new"
          hasAutoFocus={false}
          secret={draft.hidden?.[path] ?? ""}
          failure={form.errors.hidden?.includes(path) ? t("providers.edit.hiddenResend") : ""}
          onChange={(value) => change({ hidden: { ...draft.hidden, [path]: value } })}
          submit={form.submit}
        />
      ))}
      {draft.keys.map((key, index) => (
        <KeyRow
          key={key.id ?? `new-${key.row}`}
          form={form}
          index={index}
          onChange={(changes) =>
            change({ keys: draft.keys.map((k, i) => (i === index ? { ...k, ...changes } : k)) })
          }
          onRemove={() => change({ keys: draft.keys.filter((_, i) => i !== index) })}
        />
      ))}
      <HStack>
        <Button
          label={t("keys.page.add")}
          variant="secondary"
          icon={<Icon icon={icons.add} />}
          onClick={() => change({ keys: [...draft.keys, newKeyDraft()] })}
        />
      </HStack>
      {draft.prices && (
        <GroupPriceFields
          id={form.stored?.["@id"]}
          prices={draft.prices}
          errors={form.errors.prices}
          onChange={(prices) => change({ prices })}
          onEnter={form.submit}
        />
      )}
    </>
  );
}

/** The draft and its errors. A refused save brings another `stored`; the draft then builds on it. */
function useGroupDraft(family: Family, stored: Group | undefined) {
  const [base, setBase] = useState(stored);
  const [draft, setDraft] = useState<GroupDraft>(() =>
    stored
      ? draftOf(stored)
      : { name: "", baseUrl: "", prefix: "", models: "", keys: [newKeyDraft()] },
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  // An OpenAI-compatible group has no default endpoint and no catalog, so it names both.
  const compat = family === "openai-compatibility";
  // The address where a test found no model list; a group there names its models too.
  const [unlisted, setUnlisted] = useState<string>();
  const needsModels = ({ baseUrl }: GroupDraft) =>
    compat || askedAddress(family, baseUrl) === unlisted;
  const check = (next: GroupDraft) =>
    draftErrors(next, needsModels(next), stored, compat || needsAddress(family));
  if (base && stored && stored !== base) {
    const next = rebaseDraft(base, stored, draft);
    setBase(stored);
    setDraft(next);
    setErrors(check(next));
  }
  // On Enter a number field hands over its value and submits in one event, before the next render,
  // so the submit reads the draft here.
  const latest = useRef(draft);
  useLayoutEffect(() => {
    latest.current = draft;
  }, [draft]);
  const change = (changes: Partial<GroupDraft>) => {
    latest.current = { ...latest.current, ...changes };
    setDraft(latest.current);
    setErrors({});
  };
  const fields = {
    compat,
    draft,
    errors,
    change,
    hasModelField: !!stored || asksModels(family, draft.baseUrl),
    areModelsRequired: needsModels(draft),
    onModelList: (hasList: boolean) =>
      setUnlisted(hasList ? undefined : askedAddress(family, draft.baseUrl)),
  };
  return { fields, latest, setErrors, check };
}

/**
 * The form of a key group: a new one, or `stored` with every field the page can change. Mounted
 * only while open, so every opening starts from the stored group.
 */
export function GroupDialog({
  family,
  stored,
  busy,
  save,
  onClose,
}: {
  family: Family;
  /** The group being edited, as the form's save compares it; absent for a new one. */
  stored?: Group;
  busy: boolean;
  /** Writes the group; true when it was stored. */
  save: (change: (group: Group) => Group) => Promise<boolean>;
  onClose: () => void;
}) {
  const { fields, latest, setErrors, check } = useGroupDraft(family, stored);
  const { draft } = fields;
  const submit = async () => {
    if (busy) return;
    const typed = stored ? latest.current : withShownModels(family, latest.current);
    const found = check(typed);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (await save((now) => (stored ? applyDraft(now, draftOf(now), typed) : newGroup(typed))))
      onClose();
  };
  const form: Form = {
    ...fields,
    family,
    stored,
    submit: () => void submit(),
  };
  return (
    <FormDialog
      title={joinHan(
        stored
          ? t("providers.edit.title", { family: familyName(family) })
          : t("providers.add.title", { family: familyName(family) }),
      )}
      submitLabel={stored ? t("providers.edit.submit") : t("providers.add.submit")}
      busy={busy}
      onSubmit={form.submit}
      onClose={onClose}
    >
      <FormLayout>
        <EndpointFields form={form} isNew={!stored} />
        {stored ? (
          <EditFields form={form} />
        ) : (
          <TestedKeyField
            form={form}
            index={0}
            label={t("providers.add.key")}
            onChange={(secret) => form.change({ keys: [{ ...draft.keys[0], secret }] })}
          />
        )}
      </FormLayout>
    </FormDialog>
  );
}
