// The API key step's form, and the key group it adds.
import {
  draftErrors,
  newKeyDraft,
  type DraftErrors,
  type GroupDraft,
} from "../../lib/groupDraft.ts";
import type { Family } from "../../lib/providerGroups.ts";

export type KeyForm = {
  family: Family;
  name: string;
  baseUrl: string;
  secret: string;
  /** Separated by commas. */
  models: string;
};

export const emptyForm: KeyForm = {
  family: "openai-compatibility",
  name: "",
  baseUrl: "",
  secret: "",
  models: "",
};

/** Such a provider has no address and no model list of its own, so the form asks for them. */
export const isCompatible = ({ family }: Pick<KeyForm, "family">) =>
  family === "openai-compatibility";

/** The group as the shared draft holds it, without what was typed into fields no longer shown. */
export function draftOf(form: KeyForm): GroupDraft {
  const keys = [{ ...newKeyDraft(), secret: form.secret }];
  if (!isCompatible(form)) return { name: "", baseUrl: "", prefix: "", models: "", keys };
  const models = form.models.split(/[,，]/).join("\n");
  return { name: form.name, baseUrl: form.baseUrl, prefix: "", models, keys };
}

/** What keeps the form from being sent; only the form that asks for a name needs one. */
export function errorsOf(form: KeyForm): DraftErrors {
  const { name, ...errors } = draftErrors(draftOf(form), isCompatible(form));
  return name && isCompatible(form) ? { ...errors, name } : errors;
}
