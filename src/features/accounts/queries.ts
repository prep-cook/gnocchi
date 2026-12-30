import { useQuery } from "@tanstack/react-query";
import type { Row } from "../../lib/accountRows.ts";
import {
  listCredentialModels,
  readCredential,
  type Credential,
} from "../../lib/api/credentials.ts";
import { listResets } from "../../lib/usageResets.ts";
import { ownOf, type Own } from "./rows.ts";

/**
 * The usage resets of an account, asked of the provider once each time its dialog opens, where it is
 * to offer them. Nothing asks again by itself.
 */
export const useResets = (a: Credential, isOffering: boolean) =>
  useQuery({
    queryKey: ["usage-resets", a.id, a.auth_index],
    queryFn: () => listResets(a),
    enabled: isOffering,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

/** The models of an account, read anew each time a dialog shows them. */
export const accountModelsQuery = (id: string, key: string) => ({
  queryKey: ["account-models", key] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    (await listCredentialModels(id, signal)).models,
  gcTime: 0,
});

export const useAccountModels = (row: Row) => useQuery(accountModelsQuery(row.id, row.key));

/** What the list leaves out of an account. The hash is in the key, so a changed one is read again. */
export const ownQuery = (id: string, hash: string | undefined) => ({
  queryKey: ["account-own", id, hash] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Own> =>
    ownOf(await readCredential(id, signal)),
});
