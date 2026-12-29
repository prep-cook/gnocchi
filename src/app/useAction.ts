import { useState } from "react";
import { ApiError, ConnectionError, sessionMark } from "../lib/api/client.ts";
import { ConfigChangedError } from "../lib/api/config.ts";
import { t } from "../lib/i18n.ts";
import { dismissNotice, notify, type NoticeAction, type NoticeLevel } from "../lib/notify.ts";
import { errorText } from "../lib/serverErrors.ts";

/** A refusal that stands at its field already, so that no toast says it again. */
export class ShownError extends Error {}

/**
 * What a failed write tells the user, by DESIGN.md "Notifications": a failed action is an error
 * toast that stays, worded by `errorText`. Null when a field or the session already said it: a
 * rejected key signs out with its own notice, and an answer for an ended session has no reader.
 */
export function failureNotice(error: unknown): { level: NoticeLevel; message: string } | null {
  if (error instanceof ShownError) return null;
  if (error instanceof ConfigChangedError)
    return { level: "error", message: t("app.action.configChanged") };
  if (error instanceof ApiError && error.status === 401) return null;
  if (error instanceof ConnectionError && /^(signed-out|session-changed)$/.test(error.reason))
    return null;
  return { level: "error", message: errorText(error) };
}

/** A failure that left something written, with what its toast offers to do about that. */
export class OfferedError extends Error {
  readonly offer: NoticeAction;
  constructor(message: string, offer: NoticeAction, options?: ErrorOptions) {
    super(message, options);
    this.offer = offer;
  }
}

/** A page's name, its directory in src/features. */
type Page =
  | "accounts"
  | "attention"
  | "config"
  | "connect"
  | "keys"
  | "logs"
  | "models"
  | "passkeys"
  | "payload"
  | "providers"
  | "use";

/**
 * The toasts saying a write was refused for a changed server copy, by page: they outlive the visit,
 * and another page's success does not store what was refused here.
 */
const conflicts = new Map<Page, number[]>();

/** A save went through, so what the page's own such toasts asked for is done. */
function notifySaved(page: Page, message: string, offer?: NoticeAction) {
  conflicts.get(page)?.forEach(dismissNotice);
  conflicts.delete(page);
  notify("success", message, offer);
}

/** A page may reword the conflict; the refusal then stays as its `cause`. */
const isConflict = (error: unknown) =>
  [error, error instanceof Error && error.cause].some((e) => e instanceof ConfigChangedError);

/**
 * Runs `work` unless another run is still pending; true when it finished without an error in the
 * session it started in. One that outlasts its session says nothing: what it says may name
 * accounts, and nobody who asked for it is left to read it.
 */
type RunAction = (work: () => Promise<unknown>, success?: string) => Promise<boolean>;

/** The one-write-at-a-time rule, apart from React so it can be tested. */
export function createAction(setBusy: (busy: boolean) => void, page: Page): RunAction {
  let pending = false;
  return async (work, success) => {
    if (pending) return false;
    pending = true;
    setBusy(true);
    const isSameSession = sessionMark();
    try {
      await work();
      if (!isSameSession()) return false;
      if (success) notifySaved(page, success);
      return true;
    } catch (error) {
      const notice = isSameSession() ? failureNotice(error) : null;
      if (notice) {
        const offer = error instanceof OfferedError ? error.offer : undefined;
        const id = notify(notice.level, notice.message, offer);
        if (isConflict(error)) conflicts.set(page, [...(conflicts.get(page) ?? []), id]);
      }
      return false;
    } finally {
      pending = false;
      setBusy(false);
    }
  };
}

export type Action = {
  busy: boolean;
  run: RunAction;
  /**
   * For a write that says it was stored after `run`: what `run` does with its `success`. `offer` is
   * what the toast offers to do next.
   */
  saved: (message: string, offer?: NoticeAction) => void;
};

/**
 * A page's writes, one at a time: while one is pending a second press does nothing, so one press
 * is one effect. `busy` drives the pressed button's Astryx busy state; buttons are never greyed.
 */
export function useAction(page: Page): Action {
  const [busy, setBusy] = useState(false);
  const [run] = useState(() => createAction(setBusy, page));
  // As `run`, one function for the page's life, so that what holds it is not made anew.
  const [saved] = useState(
    (): Action["saved"] => (message, offer) => notifySaved(page, message, offer),
  );
  return { busy, run, saved };
}
