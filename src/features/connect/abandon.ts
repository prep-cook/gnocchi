// Ending a provider sign-in that nobody follows any more. Apart from React so it can be tested.
import { failureNotice } from "../../app/useAction.ts";
import { ApiError } from "../../lib/api/client.ts";
import { cancelSignIn, readSignIn } from "../../lib/api/oauth.ts";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";

/**
 * What a cancellation came to. The server refuses one alike for a sign-in that has ended and one
 * whose credential is being stored, so its status tells them apart. `completed` counts as storing:
 * the account was stored just before the cancellation, or since.
 */
async function cancel(signIn: string): Promise<"cancelled" | "storing" | "ended"> {
  try {
    if ((await cancelSignIn(signIn)).cancelled) return "cancelled";
    return (await readSignIn(signIn)).status === "failed" ? "ended" : "storing";
  } catch (e) {
    if (e instanceof ApiError && e.code === "not_found") return "ended";
    throw e;
  }
}

/**
 * End a sign-in nobody follows any more. A notice tells of one that can still add an account: its
 * credential is being stored, or the cancellation failed, which offers to cancel it again
 * (`isAgain`) and then tells how it went.
 */
export async function abandon(signIn: string, provider: string, isAgain = false): Promise<void> {
  const values = { provider: label(provider) };
  try {
    const end = await cancel(signIn);
    if (end === "storing") notify("info", t("connect.cancel.storing", values));
    else if (!isAgain) return;
    else if (end === "cancelled") notify("success", t("connect.cancel.done", values));
    else notify("info", t("connect.cancel.ended", values));
  } catch (e) {
    // The session ended first: there is nobody to tell, and nothing this tab can still cancel.
    if (!failureNotice(e)) return;
    notify("error", t("connect.cancel.failed", values), {
      label: t("connect.cancel.again"),
      run: () => void abandon(signIn, provider, true),
    });
  }
}
