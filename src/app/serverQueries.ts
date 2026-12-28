// The server reads several pages share, under one key factory, so a page that writes one
// refreshes it for every other page, and a page switch shows the cached answer while it rereads.
import {
  queryOptions,
  usePrefetchQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  ConfigChangedError,
  readConfig,
  replaceConfigValues,
  type ConfigChange,
} from "../lib/api/config.ts";
import { clientKeyUsage, listClientKeys } from "../lib/api/clientKeys.ts";
import { listCredentials, type Credential, type CredentialList } from "../lib/api/credentials.ts";
import { modelPrices, type PriceList } from "../lib/api/modelPrices.ts";
import { apiKeyUsage } from "../lib/api/observability.ts";
import { reconcile } from "../lib/compare.ts";
import { absent, isSwitchOff, storedValue } from "../lib/configPath.ts";
import { t } from "../lib/i18n.ts";
import type { NoticeAction } from "../lib/notify.ts";
import { undoOffer } from "./undo.ts";
import type { Action } from "./useAction.ts";

export const serverKeys = {
  config: ["server", "config"] as const,
  clientKeys: ["server", "client-keys"] as const,
  // Under the keys' own, so that a write of a key rereads where it stands too.
  clientKeyUsage: ["server", "client-keys", "usage"] as const,
  credentials: ["server", "credentials"] as const,
  apiKeyUsage: ["server", "api-key-usage"] as const,
  modelPrices: ["server", "model-prices"] as const,
};

const POLL_MS = 10_000;

/**
 * Every 10 s while the tab is shown, paused while it is hidden (REQUIREMENTS). TanStack's focus
 * refetch listens to visibilitychange, so an answer older than one interval is reread as soon as
 * the tab is shown again.
 */
const polling = (poll = false) =>
  poll
    ? {
        refetchInterval: POLL_MS,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: true,
        staleTime: POLL_MS,
      }
    : {};

export const configQuery = queryOptions({
  queryKey: serverKeys.config,
  queryFn: ({ signal }) => readConfig(signal),
});

export const useConfig = () => useQuery(configQuery);

export const useClientKeys = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: serverKeys.clientKeys,
    queryFn: ({ signal }) => listClientKeys(signal),
    enabled,
  });

/** The prices name each model's sources, so what an account may serve changes them too. */
export const rereadPrices = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: serverKeys.modelPrices });

/**
 * Rereads what a write of the configuration can make stale, and resolves once it is read: the
 * configuration, the prices it sets, and where the write can have touched them the client keys it
 * holds, whose usage is read under their own key.
 */
export const rereadConfig = (queryClient: QueryClient, withClientKeys = true) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: serverKeys.config }),
    rereadPrices(queryClient),
    ...(withClientKeys ? [queryClient.invalidateQueries({ queryKey: serverKeys.clientKeys })] : []),
  ]);

/** The client keys are in the config's `access` section. */
const touchesClientKeys = ({ path }: ConfigChange) =>
  path === "access" || path.startsWith("access/");

export function useClientKeyWrite(action: Action) {
  const queryClient = useQueryClient();
  return (work: () => Promise<unknown>, success?: string) =>
    action.run(async () => {
      try {
        await work();
      } finally {
        await rereadConfig(queryClient);
      }
    }, success);
}

// One file can hold several accounts, so a row is its file and its auth index.
const credentialKey = (a: Credential) => `${a.name}\u0000${a.auth_index}`;

/** Unchanged accounts keep their objects across polls, so memoized rows skip rendering. */
export const credentialsQuery = queryOptions({
  queryKey: serverKeys.credentials,
  queryFn: ({ signal }) => listCredentials(signal),
  structuralSharing: (old: unknown, next: unknown) => {
    const before = old as CredentialList | undefined;
    const after = next as CredentialList;
    return before
      ? {
          ...after,
          credentials: reconcile(before.credentials, after.credentials, credentialKey),
        }
      : after;
  },
});

export const useCredentials = ({ poll }: { poll?: boolean } = {}) =>
  useQuery({ ...credentialsQuery, ...polling(poll) });

export const useClientKeyUsage = () =>
  useQuery({
    queryKey: serverKeys.clientKeyUsage,
    queryFn: ({ signal }) => clientKeyUsage(signal),
    ...polling(true),
  });

export const apiKeyUsageQuery = queryOptions({
  queryKey: serverKeys.apiKeyUsage,
  queryFn: ({ signal }) => apiKeyUsage(signal),
});

export const useApiKeyUsage = ({ poll }: { poll?: boolean } = {}) =>
  useQuery({ ...apiKeyUsageQuery, ...polling(poll) });

/** The price list when its source was written, and until when the one after it is awaited. */
export type AwaitedList = { was: PriceList | undefined; until: number };

/**
 * With `awaited` every 2 s: the server updates the list after it has answered the write. With
 * `isReread` again each time it is enabled, however fresh the last answer is.
 */
export const useModelPrices = ({
  enabled = true,
  awaited,
  isReread = false,
}: { enabled?: boolean; awaited?: AwaitedList; isReread?: boolean } = {}) =>
  useQuery({
    queryKey: serverKeys.modelPrices,
    queryFn: ({ signal }) => modelPrices(signal),
    enabled,
    ...(isReread && { staleTime: 0 }),
    refetchInterval: ({ state }) =>
      awaited &&
      Date.now() < awaited.until &&
      JSON.stringify(state.data?.list) === JSON.stringify(awaited.was)
        ? 2_000
        : false,
  });

/** The reads of the side bar's count, sent before the shell is drawn and not after. */
export function useEarlyReads() {
  usePrefetchQuery(credentialsQuery);
  usePrefetchQuery(configQuery);
  usePrefetchQuery(apiKeyUsageQuery);
}

/** Whether a switch of the server's config is off; see `isSwitchOff`. */
export const useIsOff = (path: string) => isSwitchOff(useConfig().data, path);

/** A refused write from a form that stays open: what was typed is still there to save again. */
export const keptDraft = (error: unknown) =>
  error instanceof ConfigChangedError
    ? new Error(t("app.action.draftKept"), { cause: error })
    : error;

/**
 * Apply `changes` in one atomic write, then reread either way so a refused write leaves
 * the page showing the server copy. They are made inside the action, so a change that finds its
 * target gone fails as a refused write. `reworded` turns a failure into the one to report; with
 * `isUndoable` the success toast offers to undo the write (see `undoOffer`). `stored` hears of
 * the revision that the write stored, before the reread.
 */
export function useConfigChanges(action: Action) {
  const queryClient = useQueryClient();
  return async (
    changes: () => readonly ConfigChange[],
    success?: string,
    reworded: (error: unknown) => unknown = (error) => error,
    isUndoable = false,
    stored?: (revision: number) => void,
  ) => {
    let offer: NoticeAction | undefined;
    let list: readonly ConfigChange[] = [];
    const reread = () => rereadConfig(queryClient, list.some(touchesClientKeys));
    const ok = await action.run(async () => {
      try {
        list = changes();
        const receipt = await replaceConfigValues(list);
        stored?.(receipt.revision);
        if (isUndoable) offer = await undoOffer(receipt, list, reread);
      } catch (error) {
        throw reworded(error);
      } finally {
        await reread();
      }
    });
    if (ok && success) action.saved(success, offer);
    return ok;
  };
}

/**
 * Replace one value against the baseline this render shows. `next` may be a function, run inside
 * the action.
 */
export function useConfigWrite(action: Action) {
  const apply = useConfigChanges(action);
  const config = useConfig().data;
  // Before the first read there is nothing shown to write over; pages offer no write then.
  return (
    path: string,
    next: unknown,
    success?: string,
    reworded?: (e: unknown) => unknown,
    isUndoable?: boolean,
  ) =>
    config
      ? apply(
          () => [
            {
              path,
              before: storedValue(config, path),
              next: typeof next === "function" ? (next as () => unknown)() : next,
              unset: absent,
            },
          ],
          success,
          reworded,
          isUndoable,
        )
      : Promise.resolve(false);
}
