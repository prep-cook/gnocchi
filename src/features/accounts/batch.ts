// How a batch write runs and words its failures (writes.tsx), apart from React so it can be tested.
import { failureNotice } from "../../app/useAction.ts";
import { ApiError, ConnectionError } from "../../lib/api/client.ts";
import { list, t } from "../../lib/i18n.ts";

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

/** The partial outcome: what finished, then each failure with its reason. */
export function partialText(done: string, failed: { name: string; why?: string }[]) {
  const each = failed.map((f) => (f.why ? t("accounts.batch.failedWhy", f) : f.name));
  return t("accounts.batch.partial", { done, count: failed.length, names: list(each) });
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
