// How a batch write runs and words its failures (writes.tsx), apart from React so it can be tested.
import { failureNotice, OfferedError } from "../../app/useAction.ts";
import { ApiError, ConnectionError } from "../../lib/api/client.ts";
import { list, t } from "../../lib/i18n.ts";
import type { NoticeAction } from "../../lib/notify.ts";

/**
 * Why one request of a batch failed, worded as a single write's notice: a lost connection reads
 * as text, not as its reason code. Null when the session is over, as failureNotice says.
 */
export const failureWhy = (error: unknown) => failureNotice(error)?.message ?? null;

/** Whether a write was refused because the account is not as it was shown. */
export const isStale = (e: unknown) => e instanceof ApiError && e.status === 412;

/**
 * One request for all of a batch, then the reread list. After a success or a stale refusal the
 * selection goes on from what that list shows (`repick`), so the next press names that.
 */
export async function sendAtOnce(
  page: { reload: () => Promise<boolean>; repick: () => void },
  send: () => Promise<unknown>,
) {
  try {
    await send();
  } catch (e) {
    if (isStale(e) && (await page.reload())) page.repick();
    throw e;
  }
  if (await page.reload()) page.repick();
}

/** How many of each kind, in words; one kind alone names only that kind. */
export function countText(accounts: number, keys: number) {
  const first = t("accounts.count.accounts", { count: accounts });
  if (!keys) return first;
  const second = t("accounts.count.keys", { count: keys });
  return accounts ? t("accounts.count.both", { first, second }) : second;
}

export type Failed = { name: string; why?: string };

/** One part of a batch: what it writes by name, what it says once done, and its write. */
export type Part = {
  names: string[];
  done: string;
  send: () => Promise<unknown>;
  /** What the notice offers to do about what this part wrote, once it was sent. */
  offer?: () => NoticeAction | undefined;
};

/** What the notice of a batch of these parts offers. */
export const offerOf = (parts: Part[]) => parts.map((p) => p.offer?.()).find(Boolean);

/** Thrown by a part that refused some or all of its own; `done` is "" where it wrote nothing. */
export class PartlyDone extends Error {
  readonly done: string;
  readonly failed: Failed[];
  constructor(done: string, failed: Failed[], cause: unknown) {
    super(done, { cause });
    this.done = done;
    this.failed = failed;
  }
}

/** What the finished parts say, in one line; "" where none finished. */
const doneText = (done: string[]) =>
  done.length > 1
    ? t("accounts.batch.doneBoth", { first: done[0], second: done[1] })
    : (done[0] ?? "");

/**
 * Sends the parts one after the other, also once the page that asked is gone, and words what
 * finished. Only the end of the session they were confirmed in stops them. A batch of one part
 * whose write failed fails with its error as it is; any other that did not wholly finish, with what
 * finished and what failed by name, and the undo of what was written.
 */
export async function sendParts(isSameSession: () => boolean, parts: Part[]) {
  const done: string[] = [];
  const failed: Failed[] = [];
  let first: unknown;
  for (const part of parts) {
    if (!isSameSession()) throw new ConnectionError("session-changed");
    try {
      await part.send();
      done.push(part.done);
    } catch (e) {
      if (e instanceof PartlyDone) {
        if (e.done) done.push(e.done);
        failed.push(...e.failed);
        first ??= e.cause;
        continue;
      }
      const why = failureWhy(e);
      if (why === null || parts.length === 1) throw e;
      first ??= e;
      failed.push(...part.names.map((name) => ({ name, why })));
    }
  }
  const words = doneText(done);
  if (!failed.length) return words;
  const text = partialText(words, failed);
  const offered = offerOf(parts);
  if (offered) throw new OfferedError(text, offered, { cause: first });
  throw new Error(text, { cause: first });
}

/** The partial outcome: what finished, then each failure with its reason. */
export function partialText(done: string, failed: { name: string; why?: string }[]) {
  const each = failed.map((f) => (f.why ? t("accounts.batch.failedWhy", f) : f.name));
  const words = { count: failed.length, names: list(each) };
  return done
    ? t("accounts.batch.partial", { done, ...words })
    : t("accounts.batch.allFailed", words);
}

/**
 * Sends each unit past ordinary failures and returns the ones that failed, with the server's
 * message. The batch stops at once when the session ends or the page that started it is gone,
 * so it never goes on under another session.
 */
export async function sendEach<T>(
  page: { reload: () => Promise<boolean>; isMounted: () => boolean },
  units: T[],
  send: (u: T) => Promise<unknown>,
) {
  const why = new Map<T, string>();
  for (const u of units) {
    // An ended session has no reader, as useAction's failureNotice says, so this stops quietly.
    if (!page.isMounted()) throw new ConnectionError("session-changed");
    try {
      await send(u);
    } catch (e) {
      const reason = failureWhy(e);
      if (reason === null) throw e;
      why.set(u, reason);
    }
    await page.reload();
  }
  return units.filter((u) => why.has(u)).map((u) => ({ u, why: why.get(u) }));
}
