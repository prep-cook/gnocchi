// Adding and deleting a passkey, which the server takes only with the management key typed again.
import { ApiError, request } from "./api/client.ts";
import { deletePasskey, finishPasskey, startPasskey, type Passkey } from "./api/passkeys.ts";
import { routes } from "./api/routes.ts";
import { t } from "./i18n.ts";
import { createPasskey } from "./passkey.ts";
import { isCancelled, passkeyErrorText } from "./passkeyErrors.ts";
import { errorText } from "./serverErrors.ts";
import { signInHelp } from "./session.ts";

/** The typed management key is wrong; the session stands. */
export class WrongKeyError extends Error {}

/** The server's limits, as its API describes them. */
export const MAX_PASSKEYS = 16;
export const MAX_NAME = 64;
export const isPasskeyName = (name: string) => name !== "" && [...name].length <= MAX_NAME;

/** Whether `name` would show the key, which is sent without the blanks around it. */
export function holdsKey(name: string, key: string) {
  const bare = key.trim();
  return bare !== "" && name.trim().includes(bare);
}

/**
 * Says what a refusal means. The server answers 401 to a wrong key and to an ended session alike;
 * asking for the session tells them apart, and signs the tab out when it has ended.
 */
async function reject(e: unknown): Promise<never> {
  if (!(e instanceof ApiError)) throw e;
  if (e.status === 401 && e.code !== "passkey_refused") {
    await request(routes.checkSession);
    throw new WrongKeyError(t("app.signIn.wrongKey"));
  }
  // 403 is mostly the address banned for wrong keys, which the sign-in page words.
  const text = e.status === 403 ? signInHelp(e) : (passkeyErrorText(e) ?? errorText(e));
  throw new Error(text, { cause: e });
}

/** Says why the browser made no passkey; a cancelled prompt passes as it is. */
function rejectPrompt(e: unknown): never {
  if (isCancelled(e)) throw e;
  const { name, message } = e instanceof Error ? e : new Error(String(e));
  // The authenticator holds one of the passkeys that the options exclude.
  if (name === "InvalidStateError") throw new Error(t("passkeys.error.exists"), { cause: e });
  if (name === "SecurityError") throw new Error(t("passkeys.error.address"), { cause: e });
  const detail = message ? `${name}: ${message}` : name;
  throw new Error(t("passkeys.error.browser", { detail }), { cause: e });
}

/** Whether the server may have stored the passkey all the same: it could not say, or did not. */
const isUnconfirmed = (e: unknown) => !(e instanceof ApiError) || e.status >= 500;

/**
 * Adds a passkey called `label` and answers with it; null when the person cancels the browser's
 * prompt or `signal` aborts. `unconfirmed` runs when it failed but may be stored.
 */
export async function addPasskey(
  label: string,
  key: string,
  signal: AbortSignal,
  unconfirmed: () => void,
) {
  try {
    const { ceremony_id, public_key } = await startPasskey(label, key, signal).catch(reject);
    const credential = await createPasskey(public_key, signal).catch(rejectPrompt);
    return await finishPasskey({ ceremony_id, credential }, signal).catch((e: unknown) => {
      if (isUnconfirmed(e)) unconfirmed();
      return reject(e);
    });
  } catch (e) {
    if (isCancelled(e)) return null;
    throw e;
  }
}

/**
 * Deletes a passkey. Resolves once the server has ended every session, with false when it could not
 * confirm the deletion itself.
 */
export async function removePasskey(passkey: Passkey, key: string) {
  try {
    await deletePasskey(passkey, key);
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.code === "store_failed") return false;
    return reject(e);
  }
}
