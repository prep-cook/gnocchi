// Every write on Accounts, one at a time through the page's useAction (PAGE-MAP "Writes"). Each
// batch acts on whole files, because the server deletes and toggles by file (REQUIREMENTS
// intentional design). Deleting and switching is one request that changes all accounts or none;
// refreshing and uploading rereads the list after each request so the table shows progress.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "../../components/ConfirmDialog.tsx";
import { serverKeys } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import type { Row } from "../../lib/accountRows.ts";
import { ApiError, ConnectionError } from "../../lib/api/client.ts";
import {
  deleteCredentials,
  refreshCredential,
  switchCredentials,
  uploadCredentials,
  type Credential,
  type CredentialList,
} from "../../lib/api/credentials.ts";
import { credName } from "../../lib/credentials.ts";
import { list, t } from "../../lib/i18n.ts";
import { serverErrorText } from "../../lib/serverErrors.ts";
import { partialText, sendAtOnce, sendEach } from "./batch.ts";
import { isFor, namedFiles, notShown, onePerFile, reach, toSwitch, type UnderWay } from "./rows.ts";
import { checkUploads } from "./uploads.ts";

const NONE: ReadonlySet<string> = new Set();

/** A question before a destructive or far-reaching write. */
type Ask = { title: string; description: string; actionLabel: string; run: () => void };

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
type Context = {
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
};

/** The accounts a write changes: those of the selection it skips are not busy, those of one file are. */
const keysOf = (rows: Row[]) => new Set(rows.map((r) => r.key));

const repicking = (c: Context, rows: Row[]) => ({
  reload: c.reload,
  repick: () => c.repick(rows.map((r) => r.account)),
});

/** Enable or disable every account the selection reaches, asking when others change too. */
function setStatus(c: Context, rows: Row[], selected: ReadonlySet<string>, disabled: boolean) {
  const units = toSwitch(reach(rows, selected), selected, disabled);
  const also = units.filter((r) => !selected.has(r.key));
  const count = units.length;
  const accounts = onePerFile(units, selected);
  const go = () =>
    void c.run(
      disabled ? "disable" : "enable",
      keysOf(units),
      () => sendAtOnce(repicking(c, units), () => switchCredentials(accounts, disabled)),
      disabled ? t("accounts.batch.disabled", { count }) : t("accounts.batch.enabled", { count }),
    );
  if (!also.length) return go();
  c.ask({
    title: disabled
      ? t("accounts.confirm.disableTitle", { count: units.length })
      : t("accounts.confirm.enableTitle", { count: units.length }),
    description: t("accounts.confirm.sameFiles", { names: names(also) }),
    actionLabel: disabled ? t("accounts.actions.disable") : t("accounts.actions.enable"),
    run: go,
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

/**
 * Delete whole files, after a question that names some of them with their accounts and counts the
 * rest and those that are not among the rows `shown`; `deleted` gets the keys of all.
 */
function remove(
  c: Context,
  files: Row[][],
  selected: ReadonlySet<string>,
  shown: Row[],
  deleted: (keys: string[]) => void,
) {
  const deletable = files.filter((g) => !g[0].account.runtime_only);
  const accounts = onePerFile(deletable.flat(), selected);
  const keys = keysOf(deletable.flat());
  const { named, more } = namedFiles(deletable, selected);
  // A file of one account goes by the account's name; one that holds more is named with them all.
  const each = named.map((g) =>
    g.length > 1
      ? t("accounts.confirm.fileWith", { file: g[0].account.name, names: names(g) })
      : g[0].name,
  );
  if (more) each.push(t("accounts.confirm.more", { count: more }));
  const send = async () => {
    // A poll may take the rows before the answer comes.
    c.beforeDelete([...keys]);
    await deleteCredentials(accounts);
    deleted([...keys]);
  };
  const go = () =>
    void c.run(
      "delete",
      keys,
      () => sendAtOnce(repicking(c, deletable.flat()), send),
      t("accounts.batch.deleted", { count: deletable.length }),
    );
  c.ask({
    title: t("accounts.confirm.deleteTitle", { count: keys.size }),
    description: t("accounts.confirm.deleteFiles", {
      count: deletable.length,
      files: list(each),
      hidden: notShown(keys, shown),
    }),
    actionLabel: t("accounts.actions.delete"),
    run: go,
  });
}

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
          ...result.failed.map((f) => ({ name: f.name, why: serverErrorText(f.detail) })),
        );
      };
      const failed = await sendEach(c, units, send);
      for (const { u, why } of failed) refused.push({ name: list(u.map((f) => f.name)), why });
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
  /** A write runs and would drop another: what starts one waits for it. */
  busy,
  /** The button `id` started the write under way, for one of `keys` when they are given. */
  isBusy: (id: string, keys?: ReadonlySet<string>) => busy && isFor(underWay, id, keys),
  setStatus: (rows: Row[], selected: ReadonlySet<string>, disabled: boolean) =>
    setStatus(c, rows, selected, disabled),
  refresh: (files: Row[][], selected: ReadonlySet<string>) => refresh(c, files, selected),
  remove: (
    files: Row[][],
    selected: ReadonlySet<string>,
    shown: Row[],
    deleted: (keys: string[]) => void,
  ) => remove(c, files, selected, shown, deleted),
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
 * `repick` hears of accounts whose documents were written, or shown anew after a refusal, and
 * `beforeDelete` of accounts about to be deleted while their rows still stand. `writes` stays one
 * object until a write starts or ends, so that a poll does not draw the rows that hold it.
 */
export function useWrites(
  repick: (accounts: Credential[]) => void,
  beforeDelete: (keys: string[]) => void,
) {
  const { busy, run } = useAction("accounts");
  const queryClient = useQueryClient();
  const [underWay, setUnderWay] = useState<UnderWay>({ id: "", keys: NONE });
  const [question, setQuestion] = useState<Ask | null>(null);
  const isMounted = useMounted();
  const c = useMemo(
    (): Context => ({
      // The busy mark moves only when the action takes the work; a press while busy does nothing.
      run: (id, keys, work, success) =>
        run(async () => {
          setUnderWay({ id, keys });
          await work();
        }, success),
      reload: () =>
        queryClient
          .refetchQueries({ queryKey: serverKeys.credentials }, { throwOnError: true })
          .then(
            () => true,
            (e: unknown) => {
              if (endsSession(e)) throw e;
              return false;
            },
          ),
      isMounted,
      current: () =>
        queryClient.getQueryData<CredentialList>(serverKeys.credentials)?.credentials ?? [],
      repick,
      beforeDelete,
      ask: setQuestion,
    }),
    [run, queryClient, isMounted, repick, beforeDelete],
  );
  const dialog = (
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
  );
  const writes = useMemo(() => writesOf(c, busy, underWay), [c, busy, underWay]);
  return { writes, dialog };
}
