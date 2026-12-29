import { useQuery } from "@tanstack/react-query";
import type { Credential } from "../../lib/api/credentials.ts";
import { listResets } from "../../lib/codexCredits.ts";

/**
 * The usage resets of an account, asked of the provider once each time its dialog opens, where it is
 * to offer them. Nothing asks again by itself.
 */
export const useResets = (a: Credential, isOffering: boolean) =>
  useQuery({
    queryKey: ["codex-resets", a.id, a.auth_index],
    queryFn: () => listResets(a),
    enabled: isOffering,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
