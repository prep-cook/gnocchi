// What the wizard's last step says about each way, in the current language.
import { credName, label, planName } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { quotaErrorText } from "../../lib/quota.ts";
import type { Flow } from "./settle.ts";
import type { SignIn } from "./useSignIn.ts";

export type Outcome = { isFailed: boolean; title: string; description?: string };

const failed = (title: string, description?: string): Outcome => ({
  isFailed: true,
  title,
  description: description || undefined,
});

/** An account's name, with its plan where the provider names one. */
function accountLine({ account, read }: Flow) {
  if (!account) return t("connect.result.saved");
  const name = credName(account);
  const plan = planName(account, read);
  return plan ? t("connect.result.account", { name, plan }) : name;
}

/** How the sign-in ended; null while it has not. */
export function signInOutcome(provider: string, { flow, failure }: SignIn): Outcome | null {
  const values = { provider: label(provider) };
  if (failure) return failed(t("connect.result.failed", values), failure);
  switch (flow?.phase) {
    case "ok": {
      const isKnown = !!flow.account && !!flow.seen?.has(flow.account.name);
      return {
        isFailed: false,
        title: isKnown ? t("connect.result.renewed", values) : t("connect.result.added", values),
        description: accountLine(flow),
      };
    }
    case "refused":
      return failed(
        t("connect.result.refused", values),
        flow.read?.error && quotaErrorText(flow.read.error),
      );
    case "error":
      return failed(t("connect.result.failed", values), flow.problem);
    case "unknown":
      return failed(t("connect.result.unknown"), t("connect.result.unknownNote"));
    default:
      return null;
  }
}
