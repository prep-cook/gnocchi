// What the accounts page reads and keeps. The search, the filters and the open row are in the hash;
// the selection is the page's, and the folded cards the browser's.
import { useEffect, useRef, useState } from "react";
import {
  asPicked,
  cardsOf,
  drawnOf,
  itemsOf,
  limitOf,
  pickHashes,
  pruneSelection,
  stateFilterOf,
  tellApart,
  typeFilterOf,
  unpick,
  useHeldDraft,
  useNow,
  useWrites,
  type AccountProps,
  type Item,
  type Picked,
} from "../../../features/accounts";
import { accountsHref, type ListView, type Row } from "../../../lib/accountRows.ts";
import { entryId } from "../../../lib/providerGroups.ts";
import { initialFolded, storeFolded } from "../../preferences.ts";
import { parseHash } from "../../routes.ts";
import { useAccountRows } from "../../useAccountRows.ts";
import { useAction } from "../../useAction.ts";
import { useGroupWrites } from "../../useGroupWrites.ts";
import { useHashParams } from "../../useHashRoute.ts";
import { useKeyEntries } from "../../useKeyEntries.ts";

function useSelection(rows: Row[]) {
  const [picked, setPicked] = useState<Picked>(() => new Map());
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const present = pruneSelection(rows, selected);
  if (present !== selected) setSelected(present);
  // A batch names each document as it was when the account was selected, whatever a later poll shows.
  const hashes = pickHashes(picked, rows, present);
  if (hashes !== picked) setPicked(hashes);
  return {
    selected,
    setSelected,
    /** Every account, the selected ones naming the documents they were selected with. */
    asPicked: asPicked(rows, picked),
    repick: (accounts: Parameters<typeof unpick>[1]) => setPicked((p) => unpick(p, accounts)),
  };
}

/** The folded cards. Choosing a provider unfolds its card once. */
function useFolded(provider: string) {
  const [folded, setFolded] = useState(initialFolded);
  const [seen, setSeen] = useState("");
  if (provider !== seen) {
    setSeen(provider);
    if (folded.has(provider)) setFolded(new Set([...folded].filter((id) => id !== provider)));
  }
  useEffect(() => storeFolded(folded), [folded]);
  return [folded, setFolded] as const;
}

/** The key groups, and the writes their rows and details start. */
function useGroups(afterDelete: () => void) {
  const keys = useKeyEntries();
  const action = useAction("providers");
  const writes = useGroupWrites(
    action,
    (family, index) =>
      keys.entries?.find((e) => e.family === family && e.index === index)?.name ?? "",
    afterDelete,
  );
  return { keys, entries: keys.entries ?? [], writes, isBusy: action.busy };
}

/** When the details close and take focus with them, focus goes back to the row's link. */
function useFocusBack(openId: string) {
  const was = useRef(openId);
  useEffect(() => {
    const closed = was.current;
    was.current = openId;
    if (!closed || openId) return;
    requestAnimationFrame(() => {
      // Only focus that the closing details dropped; a move made on purpose stays.
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`a[data-open="${CSS.escape(closed)}"]`)?.focus();
    });
  }, [openId]);
}

/**
 * The rows each card draws: its first ones, more by its button, and the open and focused rows.
 * `open` is the row whose details are open and its card.
 */
function useDrawn(open: { card: string; id: string } | undefined) {
  const [presses, setPresses] = useState<Record<string, number>>({});
  // The row focus or the details last touched in each card, so focus can return to it.
  const [touched, setTouched] = useState<Record<string, string>>({});
  const [seen, setSeen] = useState("");
  const openId = open?.id ?? "";
  const touch = (card: string, id: string) =>
    setTouched((now) => (now[card] === id ? now : { ...now, [card]: id }));
  if (openId !== seen) {
    setSeen(openId);
    if (open) touch(open.card, open.id);
  }
  return {
    of: (card: string, items: Item[]) =>
      drawnOf(items, limitOf(presses[card] ?? 0), [openId, touched[card] ?? ""]),
    showMore: (card: string) => setPresses((now) => ({ ...now, [card]: (now[card] ?? 0) + 1 })),
    touch,
  };
}

/** `afterDelete` moves focus somewhere that still exists once a deleted group's row is gone. */
export function useAccountsPage(afterDelete: () => void) {
  const [params, setParams] = useHashParams();
  const openId = params.open ?? "";
  const now = useNow(!!openId);
  const { credentials, quota, rows } = useAccountRows(now);
  const groups = useGroups(afterDelete);
  const { entries } = groups;
  const selection = useSelection(rows);
  const writes = useWrites(selection.repick);
  const [folded, setFolded] = useFolded(params.provider ?? "");
  const all = cardsOf(rows, entries);
  const view = {
    q: params.q ?? "",
    provider: all.find((card) => card.id === params.provider)?.id ?? "",
    type: typeFilterOf(params.type),
    state: stateFilterOf(params.state),
  };
  const open = rows.find((r) => r.id === openId);
  const openEntry = open ? undefined : entries.find((e) => entryId(e) === openId);
  const held = useHeldDraft(open);
  useFocusBack(openId);
  const {
    of: drawnIn,
    showMore,
    touch,
  } = useDrawn(
    open
      ? { card: open.provider, id: open.key }
      : openEntry && { card: openEntry.family, id: openId },
  );
  const cards = all.map((card) => {
    const items = itemsOf(
      rows.filter((r) => r.provider === card.id),
      entries.filter((e) => e.family === card.id),
      view,
    );
    return { card, items, drawn: drawnIn(card.id, items) };
  });
  const listed = cards.filter(
    (c) => c.items.length && (!view.provider || c.card.id === view.provider),
  );
  const isLoading = credentials.isPending || groups.keys.isPending;
  /** The rows that the search and the filters leave; undefined while none is used or read. */
  const count =
    !isLoading && Object.values(view).some(Boolean)
      ? listed.reduce((sum, c) => sum + c.items.length, 0)
      : undefined;
  // The accounts on screen: not those of a folded card or past a card's cut.
  const shown = listed
    .filter((c) => !folded.has(c.card.id))
    .flatMap((c) => c.drawn.flatMap((i) => (i.row ? [i.row] : [])));
  const apart = tellApart(rows);
  const hrefOf = (id: string) => accountsHref({ ...view, open: id });
  const go = (id: string) => {
    location.hash = hrefOf(id);
  };
  // It may run once an answer is in, so it keeps the filters that the address holds by then.
  const close = () => {
    location.hash = accountsHref({ ...parseHash(location.hash).params, open: "" });
  };
  const onDeleted = (keys: string[]) => {
    selection.setSelected((s) => new Set([...s].filter((k) => !keys.includes(k))));
    // The answer may come once another page or row is open: that one stays.
    const at = parseHash(location.hash);
    if (at.route.id !== "accounts" || !open || at.params.open !== open.id) return;
    if (keys.includes(open.key)) close();
  };
  return {
    ...{ credentials, quota, rows, groups, selection, writes, now, view },
    ...{ openId, open, openEntry, held, cards, listed, count, shown, folded, setFolded },
    ...{ apart, showMore, touch, hrefOf, go, close, onDeleted },
    isLoading,
    setView: (changes: Omit<ListView, "open">) => setParams(changes, "replace"),
    clearView: () => setParams({ q: "", provider: "", type: "", state: "" }, "replace"),
    propsOf: (row: Row): AccountProps => ({ row, rows, shown, quota, writes, now, onDeleted }),
  };
}

export type AccountsState = ReturnType<typeof useAccountsPage>;
