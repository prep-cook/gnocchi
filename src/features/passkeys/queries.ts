import { useQuery, type QueryClient } from "@tanstack/react-query";
import { listPasskeys, passkeysWorkHere, type Passkey } from "../../lib/api/passkeys.ts";

export const passkeyKeys = {
  // By the address in the setting, so that saving another one asks again.
  worksHere: (origin: string | undefined) => ["passkeys", "works-here", origin] as const,
  list: ["passkeys", "list"] as const,
};

/** Whether passkeys work at this page's address while the setting holds `origin`. */
export const useWorksHere = (origin: string | undefined, isShown: boolean) =>
  useQuery({
    queryKey: passkeyKeys.worksHere(origin),
    queryFn: ({ signal }) => passkeysWorkHere(signal),
    enabled: isShown && origin !== undefined,
  });

export const usePasskeys = (isShown: boolean) =>
  useQuery({
    queryKey: passkeyKeys.list,
    queryFn: ({ signal }) => listPasskeys(signal),
    enabled: isShown,
  });

/** Puts a new passkey into the list at once, so that it shows even when the next read fails. */
export const showAdded = (queryClient: QueryClient, added: Passkey) =>
  queryClient.setQueryData<Passkey[]>(
    passkeyKeys.list,
    (list) => list && [...list.filter(({ id }) => id !== added.id), added],
  );
