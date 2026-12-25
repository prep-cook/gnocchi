import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { FormDialog } from "../../components/FormDialog.tsx";
import { icons } from "../../components/icons.ts";
import { KeyField } from "../../components/KeyField.tsx";
import { familyName } from "../../components/keyFamilies.ts";
import { t } from "../../lib/i18n.ts";
import type { Family, Group } from "../../lib/providerGroups.ts";
import { joinHan } from "../../lib/words.ts";
import {
  applyDraft,
  draftErrors,
  draftOf,
  hiddenFields,
  MAX_WEIGHT,
  newGroup,
  newKeyDraft,
  rebaseDraft,
  type DraftErrors,
  type GroupDraft,
  type KeyDraft,
} from "../../lib/groupDraft.ts";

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
  compat: boolean;
  stored?: Group;
  draft: GroupDraft;
  errors: DraftErrors;
  change: (changes: Partial<GroupDraft>) => void;
  submit: () => void;
};

function EndpointFields({ form, isNew }: { form: Form; isNew: boolean }) {
  const { compat, draft, errors, change, submit } = form;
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
        isRequired={compat}
        isOptional={!compat}
        type="url"
        placeholder={compat ? t("providers.add.urlPlaceholder") : t("providers.add.urlDefault")}
        value={draft.baseUrl}
        onChange={(baseUrl) => change({ baseUrl })}
        onEnter={submit}
        autoComplete="off"
        status={status(errors.baseUrl && urlMessage[errors.baseUrl]())}
      />
      {(compat || !isNew) && (
        <TextArea
          label={t("providers.panel.models")}
          description={compat ? t("providers.add.modelsHint") : t("providers.edit.modelsHint")}
          isRequired={compat}
          isOptional={!compat}
          rows={3}
          hasSpellCheck={false}
          value={draft.models}
          onChange={(models) => change({ models })}
          status={status(errors.models && modelsMessage[errors.models]())}
        />
      )}
    </>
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
      <KeyField
        label={key.id ? t("providers.edit.keyKept", { n }) : t("providers.edit.keyNew", { n })}
        kind="new"
        hasAutoFocus={false}
        secret={key.secret}
        failure={errors?.secret ? secretMessage[errors.secret]() : ""}
        onChange={(secret) => onChange({ secret })}
        submit={form.submit}
      />
      <HStack gap={2} vAlign="end" hAlign="between">
        <TextInput
          label={t("providers.edit.weight", { n })}
          value={key.weight}
          onChange={(weight) => onChange({ weight })}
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
    </>
  );
}

/** The draft and its errors. A refused save brings another `stored`; the draft then builds on it. */
function useGroupDraft(compat: boolean, stored: Group | undefined) {
  const [base, setBase] = useState(stored);
  const [draft, setDraft] = useState<GroupDraft>(() =>
    stored
      ? draftOf(stored)
      : { name: "", baseUrl: "", prefix: "", models: "", keys: [newKeyDraft()] },
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  if (base && stored && stored !== base) {
    const next = rebaseDraft(base, stored, draft);
    setBase(stored);
    setDraft(next);
    setErrors(draftErrors(next, compat, stored));
  }
  return { draft, setDraft, errors, setErrors };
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
  // An OpenAI-compatible group has no default endpoint and no catalog, so it names both.
  const compat = family === "openai-compatibility";
  const { draft, setDraft, errors, setErrors } = useGroupDraft(compat, stored);
  const submit = async () => {
    if (busy) return;
    const found = draftErrors(draft, compat, stored);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (
      await save((group) => (stored ? applyDraft(group, draftOf(group), draft) : newGroup(draft)))
    )
      onClose();
  };
  const form: Form = {
    compat,
    stored,
    draft,
    errors,
    change: (changes) => {
      setDraft((d) => ({ ...d, ...changes }));
      setErrors({});
    },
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
          <KeyField
            label={t("providers.add.key")}
            kind="new"
            hasAutoFocus={false}
            secret={draft.keys[0].secret}
            failure={errors.keys?.[0].secret ? secretMessage[errors.keys[0].secret]() : ""}
            onChange={(secret) => form.change({ keys: [{ ...draft.keys[0], secret }] })}
            submit={form.submit}
          />
        )}
      </FormLayout>
    </FormDialog>
  );
}
