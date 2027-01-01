// Step 2 of the ways that are filled in here: an API key, and a Vertex service-account file.
import { FileInput } from "@astryxdesign/core/FileInput";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { InputGroup } from "@astryxdesign/core/InputGroup";
import { VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useServedModelNames } from "../../app/useServedModelNames.ts";
import { familyName, isFamily } from "../../components/keyFamilies.ts";
import { ModelsField } from "../../components/ModelsField.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { TestButton, TestResult, useUpstreamKeyTest } from "../../components/UpstreamKeyTest.tsx";
import { t } from "../../lib/i18n.ts";
import { addressHint, asksModels, modelLines, needsAddress } from "../../lib/groupDraft.ts";
import { families } from "../../lib/providerGroups.ts";
import { addModels } from "../../lib/upstreamKey.ts";
import { addressOf, isCompatible } from "./keyForm.ts";
import type { KeyFormState } from "./useKeyForm.ts";
import type { VertexState } from "./useVertexImport.ts";

const urlMessage = {
  required: () => t("connect.key.urlRequired"),
  invalid: () => t("connect.key.urlInvalid"),
};
const modelsMessage = {
  required: () => t("connect.key.modelsRequired"),
  invalid: () => t("connect.key.modelsInvalid"),
};

const status = (message?: string) => (message ? { type: "error" as const, message } : undefined);

/** What is asked for before the key: an OpenAI-compatible provider's name, and the address. */
function AddressFields({ keys }: { keys: KeyFormState }) {
  const { form, errors, change, submit } = keys;
  const compat = isCompatible(form);
  return (
    <>
      {compat && (
        <TextInput
          label={t("connect.key.name")}
          placeholder={t("connect.key.nameHint")}
          value={form.name}
          onChange={(name) => change({ name })}
          onEnter={submit}
          hasAutoFocus
          autoComplete="off"
          status={status(errors.name && t("connect.key.nameRequired"))}
        />
      )}
      <TextInput
        label={t("connect.key.url")}
        isOptional={!compat && !needsAddress(form.family)}
        type="url"
        placeholder={addressHint(form.family) ?? t("connect.key.urlHint")}
        value={form.baseUrl}
        onChange={(baseUrl) => change({ baseUrl })}
        onEnter={submit}
        autoComplete="off"
        status={status(errors.baseUrl && urlMessage[errors.baseUrl]())}
      />
    </>
  );
}

/** The key with its test; the listed models go into the model field, where the form has one. */
function SecretField({ keys }: { keys: KeyFormState }) {
  const { form, errors, change, submit } = keys;
  const secret = errors.keys?.[0].secret;
  const message =
    secret && (secret === "spaces" ? t("connect.key.spaces") : t("connect.key.required"));
  const input = { family: form.family, baseUrl: addressOf(form), secret: form.secret };
  const test = useUpstreamKeyTest(input, keys.onModelList);
  const use = (models: string[]) => change({ models: addModels(form.models, models) });
  return (
    <VStack gap={2}>
      <InputGroup label={t("connect.key.secret")} status={status(message)}>
        {/* The group's label names the input; a label of its own would be read after it. */}
        <TextInput
          label=""
          isLabelHidden
          type="password"
          value={form.secret}
          onChange={(value) => change({ secret: value })}
          onEnter={submit}
          autoComplete="off"
        />
        <TestButton test={test} />
      </InputGroup>
      <TestResult test={test} onUse={asksModels(form.family, form.baseUrl) ? use : undefined} />
    </VStack>
  );
}

export function KeyFields({ keys }: { keys: KeyFormState }) {
  const { form, errors, config, busy, change } = keys;
  const served = useServedModelNames();
  if (config.isError && !config.data)
    return (
      <ReadError
        error={config.error}
        what={t("connect.key.config")}
        retry={() => void config.refetch()}
      />
    );
  return (
    <FormLayout>
      <Selector
        label={t("connect.key.provider")}
        options={families.map((f) => ({ value: f, label: familyName(f), icon: providerIcon(f) }))}
        value={form.family}
        // Another provider would clear the form while its key is on the way.
        isDisabled={busy}
        onChange={(family) => isFamily(family) && change({ family })}
      />
      <AddressFields keys={keys} />
      <SecretField keys={keys} />
      {asksModels(form.family, form.baseUrl) && (
        <ModelsField
          label={t("connect.key.models")}
          description={t("connect.key.modelsHint")}
          isOptional={!isCompatible(form) && !keys.isUnlisted}
          served={served}
          models={modelLines(form.models)}
          onChange={(models) => change({ models: models.join("\n") })}
          status={status(errors.models && modelsMessage[errors.models]())}
        />
      )}
    </FormLayout>
  );
}

export function FileFields({ vertex }: { vertex: VertexState }) {
  return (
    <FormLayout>
      <FileInput
        label={t("connect.vertex.file")}
        description={t("connect.vertex.fileHint")}
        value={vertex.file}
        onChange={vertex.setFile}
        accept=".json,application/json"
        isLoading={vertex.busy}
        status={status(vertex.failure)}
      />
      <TextInput
        label={t("connect.vertex.region")}
        value={vertex.region}
        onChange={vertex.setRegion}
        onEnter={vertex.submit}
        autoComplete="off"
      />
    </FormLayout>
  );
}
