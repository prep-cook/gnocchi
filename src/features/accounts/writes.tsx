// Every write on Accounts, one at a time through the page's useAction (PAGE-MAP "Writes"). Each
// batch acts on whole files, because the server deletes and toggles by file (REQUIREMENTS
// intentional design). Deleting and switching is one request that changes all accounts or none,
// and one config write that changes all key groups or none; refreshing and uploading rereads the
// list after each request so the table shows progress.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "../../components/ConfirmDialog.tsx";
import { rereadConfig, rereadPrices, serverKeys } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import type { Row } from "../../lib/accountRows.ts";
import { ApiError, ConnectionError, sessionMark } from "../../lib/api/client.ts";
import {
  deleteCredentials,
  refreshCredential,
  switchCredentials,
  uploadCredentials,
  type Credential,
  type CredentialList,
} from "../../lib/api/credentials.ts";
import { resetKeyCooldown } from "../../lib/api/observability.ts";
import { credName } from "../../lib/credentials.ts";
import { list, t } from "../../lib/i18n.ts";
import type { NoticeAction } from "../../lib/notify.ts";
import { entryId, type KeyWait } from "../../lib/providerGroups.ts";
import { serverErrorText } from "../../lib/serverErrors.ts";
import {
  countText,
  offerOf,
  partialText,
  sendAtOnce,
  sendEach,
  sendParts,
  type Part,
} from "./batch.ts";
import {
  keyPart,
  keysToSwitch,
  namedKeys,
  resetEach,
  type KeyPage,
  type PickedKeys,
} from "./keys.ts";
import { isFor, namedFiles, notShown, onePerFile, reach, toSwitch, type UnderWay } from "./rows.ts";
import { ModelsDialog } from "./ModelsDialog.tsx";
import { TestDialog } from "./TestDialog.tsx";
import { checkUploads } from "./uploads.ts";
import { UsageDialog, type UsageAsk } from "./UsageDialogs.tsx";

const NONE: ReadonlySet<string> = new Set();
const NO_KEYS: PickedKeys = { groups: [], shown: new Map() };

/** A question before a destructive or far-reaching write. */
type Ask = { title: string; description: string; actionLabel: string; run: () => void };

/** The dialogs about one account that change nothing stored. */
const views = { models: ModelsDialog, test: TestDialog };
type View = { kind: keyof typeof views; row: Row };

const names = (rows: Row[]) => list(rows.map((r) => r.name));
/** The session is over (signed out, a new key, or the key refused): nothing more may be sent. */
const endsSession = (e: unknown) =>
  (e instanceof ConnectionError && (e.reason === "signed-out" || e.reason === "session-changed")) ||
  (e instanceof ApiError && e.status === 401);

/** Throws the partial outcome: what finished, then each failure with its reason. */
function report(done: string, failed: { name: string; why?: string }[]) {
  if (!failed.length) return;
  throw new Error(partialText(done, failed));
}

/** What every write needs from the page: the one action, the list reread, and the question. */
type Context = KeyPage & {
  /** `keys` are the accounts it was asked for, whose buttons `id` show busy. */
  run: (
    id: string,
    keys: ReadonlySet<string>,
    work: () => Promise<unknown>,
    success?: string,
  ) => Promise<boolean>;
  /**
   * Rereads the list; false when the reread failed, which the list shows as its own error, so
   * a write that succeeded still reports success.
   */
  reload: () => Promise<boolean>;
  isMounted: () => boolean;
  current: () => Credential[];
  /** Selected accounts of these name the document that the reread list shows. */
  repick: (accounts: Credential[]) => void;
  beforeDelete: (keys: string[]) => void;
  ask: (ask: Ask) => void;
  /** Opens the question for a usage reset or for a Codex account's credits. */
  askUsage: (ask: UsageAsk) => void;
  /** Opens the models of an account, or its test. */
  open: (view: View) => void;
  /** Rereads the report on the keys, which says what waits. */
  rereadUsage: () => Promise<unknown>;
  /** Says that a write was stored, with what the notice offers to do about it. */
  saved: (message: string, offer?: NoticeAction) => void;
};

/** The accounts a write changes: those of the selection it skips are not busy, those of one file are. */
const keysOf = (rows: Row[]) => new Set(rows.map((r) => r.key));

const repicking = (c: Context, rows: Row[]) => ({
  reload: c.reload,
  repick: () => c.repick(rows.map((r) => r.account)),
});

/**
 * Runs the parts of a batch of both kinds as one write of the page, `keys` naming the rows they are
 * for; the notice, of success or of what failed, offers what the parts have by then.
 */
async function sendBatch(
  c: Context,
  id: string,
  keys: string[],
  parts: Part[],
  before?: () => void,
) {
  const isSameSession = sessionMark();
  let done = "";
  const ok = await c.run(id, new Set(keys), async () => {
    before?.();
    done = await sendParts(isSameSession, parts);
  });
  if (ok) c.saved(done, offerOf(parts));
}

/**
 * Enable or disable every account the selection reaches and every key group of `groups`, asking
 * when other accounts change too.
 */
function setStatus(
  c: Context,
  rows: Row[],
  selected: ReadonlySet<string>,
  disabled: boolean,
  picked: PickedKeys = NO_KEYS,
) {
  const units = toSwitch(reach(rows, selected), selected, disabled);
  const also = units.filter((r) => !selected.has(r.key));
  const count = units.length;
  const accounts = onePerFile(units, selected);
  const keys = keysToSwitch(picked.groups, disabled);
  const parts: Part[] = [];
  if (count)
    parts.push({
      names: units.map((r) => r.name),
      done: disabled
        ? t("accounts.batch.disabled", { count })
        : t("accounts.batch.enabled", { count }),
      send: () => sendAtOnce(repicking(c, units), () => switchCredentials(accounts, disabled)),
    });
  const said = (count: number) =>
    disabled
      ? t("accounts.batch.keysDisabled", { count })
      : t("accounts.batch.keysEnabled", { count });
  if (keys.length)
    parts.push(keyPart(c, { ...picked, groups: keys }, (g) => [{ ...g, disabled }], said));
  const go = () =>
    void sendBatch(
      c,
      disabled ? "disable" : "enable",
      [...keysOf(units), ...keys.map(entryId)],
      parts,
    );
  if (!also.length) return go();
  const what = countText(count, keys.length);
  c.ask({
    title: disabled
      ? t("accounts.confirm.disableTitle", { what })
      : t("accounts.confirm.enableTitle", { what }),
    description: t("accounts.confirm.sameFiles", { names: names(also) }),
    actionLabel: disabled ? t("accounts.actions.disable") : t("accounts.actions.enable"),
    run: go,
  });
}

/** Ends the local cooldowns of these keys of a group, after the question an account's reset asks. */
function resetKeys(c: Context, id: string, name: string, waits: KeyWait[]) {
  const send = async () => {
    try {
      await resetEach(sessionMark(), waits, ({ provider, authIndex }) =>
        resetKeyCooldown(provider, authIndex),
      );
    } finally {
      await c.rereadUsage();
    }
  };
  c.ask({
    title: t("accounts.confirm.cooldownTitle", { name }),
    description: t("accounts.confirm.cooldownDetail"),
    actionLabel: t("accounts.actions.resetCooldown"),
    run: () => void c.run("cooldown", new Set([id]), send, t("accounts.done.cooldownReset")),
  });
}

/** One token refresh per file: the accounts of one file share its token. */
function refresh(c: Context, files: Row[][], selected: ReadonlySet<string>) {
  const pickOf = (g: Row[]) => g.find((r) => selected.has(r.key)) ?? g[0];
  const doneText = (count: number) => t("accounts.batch.refreshed", { count });
  return c.run(
    "refresh",
    keysOf(files.flat()),
    async () => {
      const send = (g: Row[]) => refreshCredential(pickOf(g).account.id);
      const failed = await sendEach(c, files, send);
      const renewed = files.filter((g) => !failed.some(({ u }) => u === g));
      c.repick(renewed.flat().map((r) => r.account));
      report(
        doneText(files.length - failed.length),
        failed.map(({ u, why }) => ({ name: names(u), why })),
      );
    },
    doneText(files.length),
  );
}

/** The files of a delete as its question names them, with how many of them are not shown. */
function filesText(files: Row[][], selected: ReadonlySet<string>, shown: string[]) {
  const { named, more } = namedFiles(files, selected);
  // A file of one account goes by the account's name; one that holds more is named with them all.
  const each = named.map((g) =>
    g.length > 1
      ? t("accounts.confirm.fileWith", { file: g[0].account.name, names: names(g) })
      : g[0].name,
  );
  if (more) each.push(t("accounts.confirm.more", { count: more }));
  return t("accounts.confirm.deleteFiles", {
    count: files.length,
    files: list(each),
    hidden: notShown(keysOf(files.flat()), shown),
  });
}

/**
 * Delete whole files and the key groups of `groups`, after one question that counts both, names
 * some of each and says how many are not among the rows `shown`; `deleted` gets the keys of all.
 */
function remove(
  c: Context,
  files: Row[][],
  selected: ReadonlySet<string>,
  shown: string[],
  deleted: (keys: string[]) => void,
  picked: PickedKeys = NO_KEYS,
) {
  const { groups } = picked;
  const deletable = files.filter((g) => !g[0].account.runtime_only);
  const rows = deletable.flat();
  const accounts = onePerFile(rows, selected);
  const keys = [...keysOf(rows)];
  const ids = groups.map(entryId);
  const parts: Part[] = [];
  const about: string[] = [];
  if (deletable.length) {
    const send = async () => {
      await deleteCredentials(accounts);
      deleted(keys);
    };
    parts.push({
      names: rows.map((r) => r.name),
      done: t("accounts.batch.deleted", { count: deletable.length }),
      send: () => sendAtOnce(repicking(c, rows), send),
    });
    about.push(filesText(deletable, selected, shown));
  }
  const said = (count: number) => t("accounts.batch.keysDeleted", { count });
  if (groups.length) {
    parts.push(keyPart(c, picked, () => [], said, deleted));
    const hidden = notShown(new Set(ids), shown);
    about.push(t("accounts.confirm.deleteKeys", { names: list(namedKeys(groups)), hidden }));
  }
  const all = [...keys, ...ids];
  // A poll may take the rows before the answer comes.
  const go = () => void sendBatch(c, "delete", all, parts, () => c.beforeDelete(all));
  c.ask({
    title: t("accounts.confirm.deleteTitle", { what: countText(keys.length, ids.length) }),
    description:
      about.length > 1
        ? t("accounts.confirm.both", { first: about[0], second: about[1] })
        : about[0],
    actionLabel: t("accounts.actions.delete"),
    run: go,
  });
}

/** When the server took no file of `unit`, its error is the first file's; the others get no reason. */
const firstOnly = (unit: File[], refused: { name: string; why?: string }[]) => (e: unknown) => {
  if (!(e instanceof ApiError) || e.code !== "invalid_credential") throw e;
  refused.push(
    ...unit.map((f, i) => ({
      name: f.name,
      why: i ? undefined : serverErrorText(e.code, e.message),
    })),
  );
};

/**
 * Send credential files: the new ones together, then each one that replaces a file of `known`,
 * which names the document it replaces. The outcome names each one refused here or by the server.
 */
const sendUploads = (c: Context, files: File[], known: ReadonlyMap<string, string | undefined>) =>
  c.run(
    "upload",
    NONE,
    async () => {
      const { accepted, refused: unfit } = await checkUploads(files);
      const added = accepted.filter((f) => !known.get(f.name));
      const units = accepted.filter((f) => known.get(f.name)).map((f) => [f]);
      if (added.length) units.unshift(added);
      const refused: { name: string; why?: string }[] = [...unfit];
      let saved = 0;
      const send = async (unit: File[]) => {
        const result = await uploadCredentials(unit, known.get(unit[0].name));
        saved += result.saved.length;
        refused.push(
          ...result.failed.map((f) => ({ name: f.name, why: serverErrorText(f.code, f.detail) })),
        );
      };
      const failed = await sendEach(c, units, (unit) => send(unit).catch(firstOnly(unit, refused)));
      for (const { u, why } of failed) refused.push(...u.map((f) => ({ name: f.name, why })));
      report(t("accounts.done.uploaded", { count: saved }), refused);
    },
    t("accounts.done.uploaded", { count: files.length }),
  );

/** Upload credential files, asking first when some have the file name of an account. */
function upload(c: Context, files: File[]) {
  const held = c.current().filter((a) => files.some((f) => f.name === a.id));
  // The documents as the question names them: one that was written since is not replaced.
  const known = new Map(held.map((a) => [a.id, a.document_hash]));
  const go = () => void sendUploads(c, files, known);
  if (!held.length) return go();
  const each = [...known.keys()].map((file) =>
    t("accounts.confirm.fileWith", {
      file,
      names: list(held.filter((a) => a.id === file).map(credName)),
    }),
  );
  c.ask({
    title: t("accounts.confirm.replaceTitle", { count: held.length }),
    description: t("accounts.confirm.replaceFiles", { files: list(each) }),
    actionLabel: t("accounts.actions.replace"),
    run: go,
  });
}

const writesOf = (c: Context, busy: boolean, underWay: UnderWay) => ({
  run: c.run,
  reload: c.reload,
  repick: c.repick,
  /** The account as the list shows it now. */
  current: (id: string) => c.current().find((a) => a.id === id),
  ask: c.ask,
  askUsage: c.askUsage,
  open: c.open,
  /** A write runs and would drop another: what starts one waits for it. */
  busy,
  /** The button `id` started the write under way, for one of `keys` when they are given. */
  isBusy: (id: string, keys?: ReadonlySet<string>) => busy && isFor(underWay, id, keys),
  setStatus: (rows: Row[], selected: ReadonlySet<string>, disabled: boolean, picked?: PickedKeys) =>
    setStatus(c, rows, selected, disabled, picked),
  refresh: (files: Row[][], selected: ReadonlySet<string>) => refresh(c, files, selected),
  remove: (
    files: Row[][],
    selected: ReadonlySet<string>,
    shown: string[],
    deleted: (keys: string[]) => void,
    picked?: PickedKeys,
  ) => remove(c, files, selected, shown, deleted, picked),
  resetKeys: (id: string, name: string, waits: KeyWait[]) => resetKeys(c, id, name, waits),
  upload: (files: File[]) => upload(c, files),
});

export type Writes = ReturnType<typeof writesOf>;

/** Tells whether the page still stands. */
function useMounted() {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(() => mounted.current, []);
}

/**
 * `repick` hears of accounts whose documents were written, or shown anew after a refusal,
 * `wroteKeys` of such key groups, and `beforeDelete` of rows about to be deleted while they still
 * stand. `writes` stays one
 * object until a write starts or ends, so that a poll does not draw the rows that hold it.
 */
export function useWrites(
  repick: (accounts: Credential[]) => void,
  beforeDelete: (keys: string[]) => void,
  wroteKeys: KeyPage["wroteKeys"],
) {
  const { busy, run, saved } = useAction("accounts");
  const queryClient = useQueryClient();
  const [underWay, setUnderWay] = useState<UnderWay>({ id: "", keys: NONE });
  const [question, setQuestion] = useState<Ask | null>(null);
  const [usageAsk, setUsageAsk] = useState<UsageAsk | null>(null);
  const [view, setView] = useState<View | null>(null);
  const isMounted = useMounted();
  const c = useMemo(
    (): Context => ({
      // The busy mark moves only when the action takes the work; a press while busy does nothing.
      run: (id, keys, work, success) =>
        run(async () => {
          setUnderWay({ id, keys });
          await work();
        }, success),
      reload: () => {
        void rereadPrices(queryClient);
        return queryClient
          .refetchQueries({ queryKey: serverKeys.credentials }, { throwOnError: true })
          .then(
            () => true,
            (e: unknown) => {
              if (endsSession(e)) throw e;
              return false;
            },
          );
      },
      isMounted,
      current: () =>
        queryClient.getQueryData<CredentialList>(serverKeys.credentials)?.credentials ?? [],
      repick,
      beforeDelete,
      ask: setQuestion,
      askUsage: setUsageAsk,
      open: setView,
      wroteKeys,
      rereadConfig: () => rereadConfig(queryClient, false),
      rereadUsage: () => queryClient.invalidateQueries({ queryKey: serverKeys.apiKeyUsage }),
      saved,
    }),
    [run, saved, queryClient, isMounted, repick, beforeDelete, wroteKeys],
  );
  const writes = useMemo(() => writesOf(c, busy, underWay), [c, busy, underWay]);
  const Viewed = view && views[view.kind];
  const dialog = (
    <>
      <ConfirmDialog
        isOpen={!!question}
        onOpenChange={(open) => !open && setQuestion(null)}
        title={question?.title ?? ""}
        description={question?.description ?? ""}
        actionLabel={question?.actionLabel ?? ""}
        cancelLabel={t("app.dialog.cancel")}
        onAction={() => {
          question?.run();
          setQuestion(null);
        }}
      />
      {usageAsk && <UsageDialog ask={usageAsk} writes={writes} onClose={() => setUsageAsk(null)} />}
      {Viewed && <Viewed row={view.row} writes={writes} onClose={() => setView(null)} />}
    </>
  );
  return { writes, dialog };
}
