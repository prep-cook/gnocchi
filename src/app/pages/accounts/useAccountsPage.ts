// What the accounts page reads and keeps. The search, the filters and the open row are in the hash;
// the selection is the page's, and the folded cards the browser's.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  asPicked,
  cardsOf,
  drawnOf,
  itemsOf,
  limitOf,
  pickHashes,
  pickShown,
  pruneSelection,
  shownAfter,
  stateFilterOf,
  tellApart,
  typeFilterOf,
  unpick,
  useHeldDraft,
  useNow,
  useWrites,
  type Item,
  type Picked,
  type Shown,
} from "../../../features/accounts";
import { accountsHref, type ListView, type Row } from "../../../lib/accountRows.ts";
import { entryId, type Entry } from "../../../lib/providerGroups.ts";
import { initialFolded, storeFolded } from "../../preferences.ts";
import { parseHash } from "../../routes.ts";
import { useAccountRows } from "../../useAccountRows.ts";
import { useAction } from "../../useAction.ts";
import { useGroupWrites } from "../../useGroupWrites.ts";
import { useHashParams } from "../../useHashRoute.ts";
import { useKeyEntries } from "../../useKeyEntries.ts";

/** What showed each selected key group; the page's own writes and refusals move it on. */
function useKeyPicks() {
  const [picked, setPicked] = useState<Shown>(() => new Map());
  const wrote = useCallback(
    (ids: string[], revision?: number) => setPicked((p) => shownAfter(p, ids, revision)),
    [],
  );
  return { picked, setPicked, wrote };
}

/** The selection holds the keys of accounts and the ids of key groups. */
function useSelection(
  rows: Row[],
  { entries, keys: read }: ReturnType<typeof useGroups>,
  keys: ReturnType<typeof useKeyPicks>,
) {
  const revision = read.config.data?.["@revision"];
  const [picked, setPicked] = useState<Picked>(() => new Map());
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const present = pruneSelection(rows, selected, entries.map(entryId));
  if (present !== selected) setSelected(present);
  // A batch names each document as it was when the account was selected, whatever a later poll shows.
  const hashes = pickHashes(picked, rows, present);
  if (hashes !== picked) setPicked(hashes);
  // A batch likewise refuses a key group that was written after the revision it was selected at.
  const pickedKeys = pickShown(
    keys.picked,
    present,
    () => new Map(entries.map((e) => [entryId(e), revision])),
  );
  if (pickedKeys !== keys.picked) keys.setPicked(pickedKeys);
  // Whether a phone's menu has said to select several.
  const [isSelecting, setSelecting] = useState(false);
  return {
    isSelecting,
    setSelecting,
    selected,
    setSelected,
    pickedKeys,
    wroteKeys: keys.wrote,
    /** Every account, the selected ones naming the documents they were selected with. */
    asPicked: asPicked(rows, picked),
    repick: useCallback(
      (accounts: Parameters<typeof unpick>[1]) => setPicked((p) => unpick(p, accounts)),
      [],
    ),
  };
}

/** Selecting ends with the rows it selected; a selection that stays keeps it on by itself. */
function useAccountWrites(
  selection: ReturnType<typeof useSelection>,
  beforeDelete: (keys: string[]) => void,
) {
  const { repick, wroteKeys, setSelecting } = selection;
  const before = useCallback(
    (keys: string[]) => {
      setSelecting(false);
      beforeDelete(keys);
    },
    [setSelecting, beforeDelete],
  );
  return useWrites(repick, before, wroteKeys);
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

const rowLinks = () => [...document.querySelectorAll<HTMLElement>("[role=main] a[data-row]")];
/** By comparison: an account's key holds a NUL, which no selector can name. */
const linkOf = (id: string) => rowLinks().find((link) => link.dataset.row === id);

/**
 * Focus after a deletion: told which rows go while they still stand, and once they have gone with
 * the focus, it moves to the next row's name, else the previous one's, else to `fallback`.
 */
function useFocusAfterDelete(fallback: () => void) {
  const pending = useRef<{ ids: string[]; near?: string }>(null);
  useEffect(() => {
    const move = () => {
      const going = pending.current;
      // Nothing outside a modal dialog takes the focus, also while the dialog is closing.
      if (!going || going.ids.some(linkOf) || document.querySelector("dialog:modal")) return;
      pending.current = null;
      // A closed dialog whose button is gone hands the focus to what held it: around the rows, or
      // where no row is left, the page's content. A move made on purpose stays.
      const at = document.activeElement;
      const isHolder = (node: Element) =>
        node.matches('div[tabindex="-1"]') || rowLinks().some((link) => node.contains(link));
      if (at && at !== document.body && !isHolder(at)) return;
      // Where no other row was drawn, the one that a cut list draws in their place.
      const near =
        going.near === undefined
          ? rowLinks().find((link) => link.checkVisibility())
          : linkOf(going.near);
      if (near) near.focus();
      else fallback();
    };
    move();
    // A dialog that closes after the rows have gone draws nothing anew.
    addEventListener("close", move, true);
    return () => removeEventListener("close", move, true);
  });
  return useCallback((ids: string[]) => {
    const rows = rowLinks()
      // A folded card keeps its rows in the page.
      .filter((link) => ids.includes(link.dataset.row ?? "") || link.checkVisibility())
      .map((link) => link.dataset.row ?? "");
    const first = rows.findIndex((id) => ids.includes(id));
    const stays = (id: string) => !ids.includes(id);
    const near =
      first < 0
        ? undefined
        : (rows.slice(first).find(stays) ?? rows.slice(0, first).reverse().find(stays));
    pending.current = { ids, near };
  }, []);
}

/**
 * The key groups, and the writes their rows and details start; `onWritten` hears of those that one
 * of these writes changed, with the revision it stored.
 */
function useGroups(
  now: number,
  beforeDelete: (ids: string[]) => void,
  onWritten: (ids: string[], revision: number) => void,
) {
  const keys = useKeyEntries(now);
  const action = useAction("providers");
  const writes = useGroupWrites(
    action,
    (family, index) =>
      keys.entries?.find((e) => e.family === family && e.index === index)?.name ?? "",
    (family, id) => {
      const entry = keys.entries?.find((e) => e.family === family && e.group["@id"] === id);
      if (entry) beforeDelete([entryId(entry)]);
    },
    (family, id, revision) => onWritten([`${family}:${id}`], revision),
  );
  return { keys, entries: keys.entries ?? [], writes, isBusy: action.busy };
}

const rowLink = (open: string) =>
  document.querySelector<HTMLElement>(`a[data-open="${CSS.escape(open)}"]`);

/** Beside the details the rows are taller, which can push the open one out of the window. */
export function useOpenInView(openId: string, isCompact: boolean) {
  useEffect(() => {
    if (openId) rowLink(openId)?.closest("tr")?.scrollIntoView({ block: "nearest" });
  }, [openId, isCompact]);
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
      rowLink(closed)?.focus();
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
  const touch = useCallback(
    (card: string, id: string) =>
      setTouched((now) => (now[card] === id ? now : { ...now, [card]: id })),
    [],
  );
  if (openId !== seen) {
    setSeen(openId);
    if (open) touch(open.card, open.id);
  }
  return {
    of: useCallback(
      (card: string, items: Item[]) =>
        drawnOf(items, limitOf(presses[card] ?? 0), [openId, touched[card] ?? ""]),
      [presses, touched, openId],
    ),
    showMore: useCallback(
      (card: string) => setPresses((now) => ({ ...now, [card]: (now[card] ?? 0) + 1 })),
      [],
    ),
    touch,
  };
}

/** The cards with the rows that the search and the filters of the address leave them. */
function useItems(rows: Row[], entries: Entry[], params: ListView) {
  const { q = "", provider = "" } = params;
  const type = typeFilterOf(params.type);
  const state = stateFilterOf(params.state);
  const all = useMemo(
    () =>
      cardsOf(rows, entries).map((card) => ({
        card,
        items: itemsOf(
          rows.filter((r) => r.provider === card.id),
          entries.filter((e) => e.family === card.id),
          { q, type, state },
        ),
      })),
    [rows, entries, q, type, state],
  );
  const isListed = all.some(({ card }) => card.id === provider);
  const listed = isListed ? provider : "";
  const view = useMemo(() => ({ q, provider: listed, type, state }), [q, listed, type, state]);
  return { all, view };
}

/**
 * A row as its card draws it. The table draws a row again where one of these fields changed, so
 * what a row shows of the page stands here and not in its cells.
 */
export type DrawnItem = Item & {
  href: string;
  isOpen: boolean;
  /** What tells it from an account of the card with the same name. */
  apart?: string;
  /** Milliseconds until an account's quota may be checked again. */
  wait: number;
};

/** `fallback` takes the focus where a deletion leaves no row to take it. */
export function useAccountsPage(fallback: () => void) {
  const [params, setParams] = useHashParams();
  const openId = params.open ?? "";
  const now = useNow(!!openId);
  const { credentials, quota, rows } = useAccountRows(now);
  const focusAfterDelete = useFocusAfterDelete(fallback);
  const keyPicks = useKeyPicks();
  const groups = useGroups(now, focusAfterDelete, keyPicks.wrote);
  const { entries } = groups;
  const selection = useSelection(rows, groups, keyPicks);
  const { writes, dialog } = useAccountWrites(selection, focusAfterDelete);
  const [folded, setFolded] = useFolded(params.provider ?? "");
  const { all, view } = useItems(rows, entries, params);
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
  const apart = useMemo(() => tellApart(rows), [rows]);
  const cards = useMemo(() => {
    const asDrawn = (item: Item): DrawnItem => ({
      ...item,
      href: accountsHref({ ...view, open: item.open }),
      isOpen: item.open === openId,
      apart: item.row && apart.get(item.row.key),
      wait: item.row ? quota.wait(item.row.account, now) : 0,
    });
    return all.map((c) => ({ ...c, drawn: drawnIn(c.card.id, c.items).map(asDrawn) }));
  }, [all, view, drawnIn, openId, apart, quota, now]);
  const listed = cards.filter(
    (c) => c.items.length && (!view.provider || c.card.id === view.provider),
  );
  const isLoading = credentials.isPending || groups.keys.isPending;
  /** The rows that the search and the filters leave; undefined while none is used or read. */
  const count =
    !isLoading && Object.values(view).some(Boolean)
      ? listed.reduce((sum, c) => sum + c.items.length, 0)
      : undefined;
  // The rows on screen: not those of a folded card or past a card's cut.
  const shown = listed
    .filter((c) => !folded.has(c.card.id))
    .flatMap((c) => c.drawn.map((i) => i.id));
  // It may run once an answer is in, so it keeps the filters that the address holds by then.
  const close = () => {
    location.hash = accountsHref({ ...parseHash(location.hash).params, open: "" });
  };
  // A poll may take the rows before the write's answer comes, so this knows the deleted accounts by
  // the rows of the render it was made in. A key group is named by its id.
  const onDeleted = (keys: string[]) => {
    selection.setSelected((s) => new Set([...s].filter((k) => !keys.includes(k))));
    // The answer may come once another page or row is open: that one stays.
    const at = parseHash(location.hash);
    const { open = "" } = at.params;
    const isGone = keys.includes(open) || rows.some((r) => r.id === open && keys.includes(r.key));
    if (at.route.id === "accounts" && isGone) close();
  };
  return {
    ...{ credentials, quota, rows, groups, selection, writes, dialog, now, view },
    ...{ openId, open, openEntry, held, cards, listed, count, shown, folded, setFolded },
    ...{ showMore, touch, close, onDeleted },
    isLoading,
    providers: useMemo(() => cards.map(({ card }) => card.id), [cards]),
    setView: useCallback(
      (changes: Omit<ListView, "open">) => setParams(changes, "replace"),
      [setParams],
    ),
    clearView: useCallback(
      () => setParams({ q: "", provider: "", type: "", state: "" }, "replace"),
      [setParams],
    ),
  };
}

export type AccountsState = ReturnType<typeof useAccountsPage>;
