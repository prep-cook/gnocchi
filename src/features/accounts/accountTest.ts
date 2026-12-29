// What the test of an account says once it is over, in the current language.
import type { State } from "../../components/Titled.tsx";
import { googleLink } from "../../lib/antigravityUsage.ts";
import { ApiError } from "../../lib/api/client.ts";
import type { CredentialTest } from "../../lib/api/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { errorText } from "../../lib/serverErrors.ts";

export type Outcome = {
  state: State;
  line: string;
  /** The provider's own words. */
  reply?: string;
  /** The server's, where the provider said nothing, or what the provider asks for. */
  note?: string;
};

export function resultOf(result: CredentialTest): Outcome {
  const { model, status, error } = result;
  if (!error)
    return {
      state: "ready",
      line: t("accounts.test.works", {
        model,
        time: t("logs.unit.seconds", { s: result.latency_ms / 1000 }),
      }),
    };
  if (error.code === "timeout")
    return { state: "attention", line: t("accounts.test.timeout", { model }) };
  const line =
    status === null
      ? t("accounts.test.failed", { model })
      : t("accounts.test.refused", { model, status });
  if (error.code !== "upstream_error") return { state: "attention", line, note: error.message };
  const note = googleLink(result.verification_url) && t("accounts.next.verify");
  return { state: "attention", line, reply: error.message, note };
}

/** Why the server sent nothing to the provider. */
function refusalText(error: unknown, model: string) {
  if (!(error instanceof ApiError)) return errorText(error);
  if (error.code === "credential_unavailable") return t("accounts.test.unavailable");
  if (error.code === "credential_busy") return t("accounts.test.running");
  if (error.pointer !== "/model") return errorText(error);
  return model ? t("accounts.test.notServed", { model }) : t("accounts.test.noModel");
}

export const refusalOf = (error: unknown, model: string): Outcome => ({
  state: "attention",
  line: refusalText(error, model),
});
