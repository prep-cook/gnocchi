import type { CredentialModel } from "../../lib/api/credentials.ts";

export type AccountModel = Pick<CredentialModel, "id" | "excluded">;

/** The served models in the server's order, then the excluded ones, narrowed by `search`. */
export function modelsShown(models: readonly AccountModel[], search: string): AccountModel[] {
  const sought = search.trim().toLowerCase();
  const found = models.filter(({ id }) => id.toLowerCase().includes(sought));
  return [...found.filter((m) => !m.excluded), ...found.filter((m) => m.excluded)];
}
