// The API key step's form, and the key group it adds.
import { isFamily } from "../../components/keyFamilies.ts";
import {
  addressHint,
  draftErrors,
  needsAddress,
  newKeyDraft,
  type DraftErrors,
  type GroupDraft,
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

/** Such a provider has no address and no model list of its own, so the form asks for them. */
export const isCompatible = ({ family }: Pick<KeyForm, "family">) =>
  family === "openai-compatibility";

/** Whether the form asks for an address: the server cannot serve these keys without one. */
export const asksAddress = (form: Pick<KeyForm, "family">) =>
  isCompatible(form) || needsAddress(form.family);

/** The address to store: what was typed, else the provider's own, which the empty field shows. */
export const addressOf = (form: Pick<KeyForm, "family" | "baseUrl">) =>
  asksAddress(form) ? form.baseUrl.trim() || (addressHint(form.family) ?? "") : "";

/** The group as the shared draft holds it, without what was typed into fields no longer shown. */
export function draftOf(form: KeyForm): GroupDraft {
  const keys = [{ ...newKeyDraft(), secret: form.secret }];
  const baseUrl = addressOf(form);
  if (!isCompatible(form)) return { name: "", baseUrl, prefix: "", models: "", keys };
  return { name: form.name, baseUrl, prefix: "", models: form.models, keys };
}

/** What keeps the form from being sent; only the form that asks for a name needs one. */
export function errorsOf(form: KeyForm): DraftErrors {
  const { name, ...errors } = draftErrors(
    draftOf(form),
    isCompatible(form),
    undefined,
    asksAddress(form),
  );
  return name && isCompatible(form) ? { ...errors, name } : errors;
}
