import { useMemo } from "react";
import { useCredentials } from "./serverQueries.ts";
import { useKeyEntries } from "./useKeyEntries.ts";
import { accountItems, keyItems } from "../lib/attention.ts";

/** What needs a person, as the page lists it and the side bar counts it. */
export function useAttention() {
  const credentials = useCredentials({ poll: true });
  const keys = useKeyEntries();
  const { data, dataUpdatedAt } = credentials;
  const accounts = useMemo(
    () => accountItems(data?.credentials ?? [], dataUpdatedAt),
    [data, dataUpdatedAt],
  );
  const groups = useMemo(() => keyItems(keys.entries ?? []), [keys.entries]);
  return {
    credentials,
    keys,
    accounts,
    groups,
    isPending: credentials.isPending || keys.isPending,
    /** Every read has answered once, so the two lists leave nothing out. */
    isComplete: !!credentials.data && !!keys.entries && !!keys.usage.data,
  };
}

/** How many things need a person; undefined until every read has answered. */
export function useAttentionCount(): number | undefined {
  const { accounts, groups, isComplete } = useAttention();
  return isComplete ? accounts.length + groups.length : undefined;
}
