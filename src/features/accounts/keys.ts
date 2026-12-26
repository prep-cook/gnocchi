// The key groups' part of a batch, apart from React so it can be tested: which of them change, the
// one config write that changes them all, and what the selection means afterwards.
import { undoOffer } from "../../app/undo.ts";
import {
  ConfigChangedError,
  providerRevision,
  readConfig,
  replaceConfigValues,
  type Config,
  type ConfigChange,
} from "../../lib/api/config.ts";
import { absent, storedValue } from "../../lib/configPath.ts";
import { list, t } from "../../lib/i18n.ts";
import type { NoticeAction } from "../../lib/notify.ts";
import {
  entryId,
  groupsOf,
  storedGroups,
  type Entry,
  type Group,
  type KeyWait,
} from "../../lib/providerGroups.ts";
import { failureWhy, PartlyDone, type Part } from "./batch.ts";
import { dropPicked, NAMED } from "./rows.ts";

/** By entry id, the config revision that showed each key group when it was selected. */
export type Shown = ReadonlyMap<string, number | undefined>;
/** The selected key groups, and what showed each of them when it was selected. */
export type PickedKeys = { groups: Entry[]; shown: Shown };

/** The groups to switch to `disabled`: those not yet in that state. */
export const keysToSwitch = (groups: Entry[], disabled: boolean) =>
  groups.filter((e) => !!e.group.disabled !== disabled);

/**
 * One change for each family that holds one of `groups`: its list with each of them as `change`
 * leaves it, written over `config` and only while each is the one that `shown` names.
 */
export function keyChanges(
  config: Config,
  { groups, shown }: PickedKeys,
  change: (group: Group) => Group[],
): ConfigChange[] {
  return [...new Set(groups.map((e) => e.family))].map((family) => {
    const path = `api-keys/${family}`;
    const picked = groups.filter((e) => e.family === family && e.group["@id"]);
    const ids = picked.map((e) => e.group["@id"]);
    return {
      path,
      before: storedValue(config, path),
      next: groupsOf(storedGroups(config, family)).flatMap((g) =>
        ids.includes(g["@id"]) ? change(g) : [g],
      ),
      unset: absent,
      providers: picked.map((e) => ({ id: e.group["@id"]!, shown: shown.get(entryId(e)) })),
    };
  });
}

/**
 * `shown` after this page wrote the groups `ids` as `revision`: a selected one of them means what
 * that write left. Without a revision they are picked anew from what the list shows.
 */
export function shownAfter(shown: Shown, ids: string[], revision?: number): Shown {
  if (revision === undefined) return dropPicked(shown, ids);
  return new Map([...shown].map(([id, at]) => [id, ids.includes(id) ? revision : at]));
}

/**
 * Writes, in one request, every picked group that is still the one selected, over the configuration
 * as it is by now; `changed` are those left alone. No `receipt` where that is all of them.
 */
export async function writeKeys(picked: PickedKeys, change: (group: Group) => Group[]) {
  const config = await readConfig();
  const revisions = new Map<string, number>();
  await Promise.all(
    picked.groups.map(async (e) => {
      const rev = await providerRevision(e.group["@id"]!, picked.shown.get(entryId(e)));
      if (rev !== null) revisions.set(e.group["@id"]!, rev);
    }),
  );
  const isSame = (e: Entry) => revisions.has(e.group["@id"]!);
  const written = picked.groups.filter(isSame);
  const changed = picked.groups.filter((e) => !isSame(e));
  const changes = keyChanges(config, { ...picked, groups: written }, change);
  const receipt = written.length ? await replaceConfigValues(changes, revisions) : undefined;
  return { written, changed, changes, receipt };
}

/** What the key part needs of the page. */
export type KeyPage = {
  /** Rereads the configuration after a write of it. */
  rereadConfig: () => Promise<unknown>;
  /** As `shownAfter`, for the page's selection. */
  wroteKeys: (ids: string[], revision?: number) => void;
};

/**
 * The key groups' part of a batch: one config write of those still as they were selected, and the
 * undo that the server can take back, which names what it undoes. `deleted` hears of the written.
 */
export function keyPart(
  page: KeyPage,
  picked: PickedKeys,
  change: (group: Group) => Group[],
  done: (count: number) => string,
  deleted?: (ids: string[]) => void,
): Part {
  const names = picked.groups.map((e) => e.name);
  let offer: NoticeAction | undefined;
  const send = async () => {
    let result;
    try {
      result = await writeKeys(picked, change);
    } catch (error) {
      await page.rereadConfig();
      // Only a refusal shows the groups anew; after another failure they keep what was picked.
      if (error instanceof ConfigChangedError) page.wroteKeys(picked.groups.map(entryId));
      throw error;
    }
    const { written, changed, changes, receipt } = result;
    const ids = written.map(entryId);
    if (receipt) {
      // Before any reread, which may show what another has written since.
      page.wroteKeys(ids, receipt.revision);
      const restored = (revision: number) => page.wroteKeys(ids, revision);
      const undo = await undoOffer(receipt, changes, page.rereadConfig, restored);
      offer = undo && { ...undo, label: t("accounts.batch.undoKeys") };
    }
    await page.rereadConfig();
    page.wroteKeys(changed.map(entryId));
    deleted?.(ids);
    if (!changed.length) return;
    const why = t("app.action.configChanged");
    throw new PartlyDone(
      written.length ? done(written.length) : "",
      changed.map((e) => ({ name: e.name, why })),
      new ConfigChangedError(`api-keys/${changed[0].family}`),
    );
  };
  return { names, done: done(names.length), send, offer: () => offer };
}

/**
 * Ends every one of these waits, going on past a failure, and throws how many ended and how many
 * did not. A session that is over stops it.
 */
export async function resetEach(
  isSameSession: () => boolean,
  waits: KeyWait[],
  reset: (wait: KeyWait) => Promise<unknown>,
) {
  const failed: { error: unknown; why: string }[] = [];
  for (const wait of waits) {
    if (!isSameSession()) return;
    try {
      await reset(wait);
    } catch (error) {
      const why = failureWhy(error);
      if (why === null) throw error;
      failed.push({ error, why });
    }
  }
  if (!failed.length) return;
  if (waits.length === 1) throw failed[0].error;
  const counts = { cleared: waits.length - failed.length, failed: failed.length };
  const why = list([...new Set(failed.map((f) => f.why))]);
  throw new Error(t("accounts.batch.cooldownsPartial", { ...counts, why }), {
    cause: failed[0].error,
  });
}

/** The groups as a delete's question names them: the first ones, and how many more. */
export function namedKeys(groups: Entry[]) {
  const names = groups.slice(0, NAMED).map((e) => e.name);
  if (groups.length > NAMED)
    names.push(t("accounts.confirm.moreKeys", { count: groups.length - NAMED }));
  return names;
}
