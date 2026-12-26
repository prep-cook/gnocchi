// What the cards and their rows need of the page beside their own rows.
import { useLayoutEffect, useMemo, useRef } from "react";
import type { GroupAction } from "../../useGroupWrites.ts";
import type { AccountProps } from "../../../features/accounts";
import type { Row } from "../../../lib/accountRows.ts";
import { recentMinutes } from "../../../lib/credentials.ts";
import { entryId, type Entry, type KeyWait } from "../../../lib/providerGroups.ts";
import type { AccountsState } from "./useAccountsPage.ts";

/**
 * One object until a write starts or ends or a quota check moves, which every row shows: a poll
 * then draws only the rows it changed. A press reads the page as it is by then.
 */
export function useCardsPage(page: AccountsState) {
  const latest = useRef(page);
  useLayoutEffect(() => {
    latest.current = page;
  });
  const { quota, writes, groups, rows, setFolded, touch, showMore } = page;
  const { setSelected } = page.selection;
  const { isBusy, entries } = groups;
  const { toggling } = groups.writes;
  /** The period that the server's history counts. */
  const minutes = recentMinutes([...rows.map((r) => r.buckets), ...entries.map((e) => e.traffic)]);
  return useMemo(() => {
    const press = (action: GroupAction) => latest.current.groups.writes.press(action);
    return {
      ...{ minutes, quota, writes, setSelected, setFolded, touch, showMore },
      groups: { isBusy, toggling, press },
      /** What a key group's row, menu and details need; a batch keeps them waiting as well. */
      propsOfGroup: (entry: Entry) => {
        const id = entryId(entry);
        return {
          entry,
          isBusy: isBusy || writes.busy,
          press,
          reset: (waits: KeyWait[]) => writes.resetKeys(id, entry.name, waits),
          isResetting: writes.isBusy("cooldown", new Set([id])),
        };
      },
      rowsNow: () => latest.current.rows,
      propsOf: (row: Row): AccountProps => ({
        row,
        atPress: () => latest.current,
        quota,
        writes,
      }),
    };
  }, [minutes, quota, writes, isBusy, toggling, setSelected, setFolded, touch, showMore]);
}

export type CardsPage = ReturnType<typeof useCardsPage>;
