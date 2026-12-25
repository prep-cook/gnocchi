// The provider key families as the pages name them, shared by the Provider keys tab and the Connect
// dialog's API key step.
import { label } from "../lib/credentials.ts";
import { t } from "../lib/i18n.ts";
import { families, type Family } from "../lib/providerGroups.ts";

export const isFamily = (value: unknown): value is Family => families.includes(value as Family);

/** A provider's name, whether it is known for its accounts or its API keys. */
export const providerName = (id: string) => (isFamily(id) ? familyName(id) : label(id));

export const familyName = (family: Family) =>
  family === "openai-compatibility" ? t("providers.family.openaiCompatibility") : label(family);
