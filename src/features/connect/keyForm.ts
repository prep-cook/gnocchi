// The API key step's form, and the key group it adds.
import { isFamily } from "../../components/keyFamilies.ts";
import {
  addressHint,
  askedAddress,
  draftErrors,
  needsAddress,
  newKeyDraft,
  type DraftErrors,
  type GroupDraft,
  withShownModels,
} from "../../lib/groupDraft.ts";
import type { Family } from "../../lib/providerGroups.ts";
import { canConnect } from "../../lib/signInProviders.ts";

export type KeyForm = {
  family: Family;
  name: string;
  baseUrl: string;
  secret: string;
  /** One per line, as the group's draft has them. */
  models: string;
};

export const emptyForm: KeyForm = {
  family: "openai-compatibility",
  name: "",
  baseUrl: "",
  secret: "",
  models: "",
};

/** The provider whose key form `connect=` opens: one that has keys and no step of its own. */
export const keyFamily = (connect: string | undefined): Family | undefined =>
  isFamily(connect) && !canConnect(connect) ? connect : undefined;

/** What was typed belongs to the provider it was typed for, so another one starts empty. */
export const changeForm = (form: KeyForm, changes: Partial<KeyForm>): KeyForm => ({
  ...(changes.family && changes.family !== form.family ? emptyForm : form),
  ...changes,
});

/** Such a provider has no name, address or models of its own, so the form needs them. */
export const isCompatible = ({ family }: Pick<KeyForm, "family">) =>
  family === "openai-compatibility";

/**
 * The address to store: what was typed. An empty field stores the provider's own where the server
 * needs it written down, and none where the server knows it.
 */
export const addressOf = ({ family, baseUrl }: Pick<KeyForm, "family" | "baseUrl">) =>
  baseUrl.trim() || (needsAddress(family) && addressHint(family)) || "";

/** What a test's finding about the address holds for, however a slash at its end is typed. */
export const testedPlace = (form: KeyForm) =>
  `${form.family} ${askedAddress(form.family, addressOf(form))}`;

/** The group as the shared draft holds it, without what was typed into fields no longer shown. */
export function draftOf(form: KeyForm): GroupDraft {
  return withShownModels(form.family, {
    name: isCompatible(form) ? form.name : "",
    baseUrl: addressOf(form),
    prefix: "",
    models: form.models,
    keys: [{ ...newKeyDraft(), secret: form.secret }],
  });
}

/**
 * What keeps the form from being sent; only the form that asks for a name needs one. `isUnlisted`:
 * a test found no model list at the address.
 */
export function errorsOf(form: KeyForm, isUnlisted = false): DraftErrors {
  const { name, ...errors } = draftErrors(
    draftOf(form),
    isCompatible(form) || isUnlisted,
    undefined,
    isCompatible(form) || needsAddress(form.family),
  );
  return name && isCompatible(form) ? { ...errors, name } : errors;
}
