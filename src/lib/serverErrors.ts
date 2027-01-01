// What a refused request says to the operator: the page's own words for the errors it knows, the
// server's message for the rest.
import { ApiError, ConnectionError } from "./api/client.ts";
import { t } from "./i18n.ts";

/**
 * Messages the server words itself, which say more than their code; a failed sign-in has no code.
 */
const messages: Record<string, () => string> = {
  "OAuth transport failed": () => t("app.serverError.signInTransport"),
  "OAuth flow timed out": () => t("app.serverError.signInTimeout"),
  "Timeout waiting for OAuth callback": () => t("app.serverError.signInTimeout"),
  "State code error": () => t("app.serverError.signInState"),
  "Sign-in cancelled because the service is shutting down": () => t("app.serverError.shuttingDown"),
  "Authentication failed": () => t("app.serverError.signInAuth"),
  "Failed to exchange token": () => t("app.serverError.signInExchange"),
  "Failed to exchange authorization code for tokens": () => t("app.serverError.signInExchange"),
  "Failed to save authentication tokens": () => t("app.serverError.signInSave"),
  "credential recovery required": () => t("app.serverError.recovery"),
  "the file is not valid JSON": () => t("app.serverError.fileNotJson"),
  "project_id missing": () => t("app.serverError.fileNoProject"),
};

/** A sign-in's failures that the server sends as `<message>: <cause>`. */
const caused: Record<string, (detail: string) => string> = {
  "Authentication failed": (detail) => t("app.serverError.signInCause", { detail }),
  "Failed to create Devin authentication record": (detail) =>
    t("app.serverError.signInCause", { detail }),
  "Failed to exchange authorization code for tokens": (detail) =>
    t("app.serverError.signInExchangeCause", { detail }),
  "Failed to exchange token": (detail) => t("app.serverError.signInExchangeCause", { detail }),
  "Failed to fetch project ID": (detail) => t("app.serverError.signInAccountCause", { detail }),
  "Failed to fetch user info": (detail) => t("app.serverError.signInAccountCause", { detail }),
};

/** The causes the server has words of its own for; any other is a status such as `HTTP 502`. */
const causes: Record<string, () => string> = {
  "invalid response": () => t("app.serverError.causeAnswer"),
  "timed out": () => t("app.serverError.causeTimeout"),
  "transport failure": () => t("app.serverError.causeTransport"),
};

/**
 * By error code. A text with a detail carries the server's message, because only that says which
 * value was refused.
 */
const known: Record<string, (detail: string) => string> = {
  body_too_large: () => t("app.serverError.tooLarge"),
  invalid_body: (detail) => t("app.serverError.invalid", { detail }),
  invalid_config: (detail) => t("app.serverError.invalid", { detail }),
  invalid_query: (detail) => t("app.serverError.invalid", { detail }),
  invalid_credential: (detail) => t("app.serverError.credential", { detail }),
  invalid_credential_batch: (detail) => t("app.serverError.credential", { detail }),
  not_found: () => t("app.serverError.notFound"),
  not_renewable: () => t("app.serverError.notRenewable"),
  secret_destination_changed: () => t("app.serverError.secretDestination"),
  shutting_down: () => t("app.serverError.shuttingDown"),
  store_failed: (detail) => t("app.serverError.store", { detail }),
  update_check_disabled: () => t("app.serverError.updateCheckOff"),
  sign_in_failed: () => t("app.serverError.signInStart"),
  logging_disabled: () => t("app.serverError.logFileOff"),
  credential_busy: () => t("app.serverError.busy"),
  precondition_failed: () => t("app.serverError.changed"),
  credential_recovery_required: () => t("app.serverError.recovery"),
  invalid_callback: () => t("app.serverError.callback"),
  sign_in_not_pending: () => t("app.serverError.signInEnded"),
  refresh_failed: (detail) => t("app.serverError.refresh", { detail }),
  request_failed: () => t("app.serverError.remoteFailed"),
  unexpected_status: (detail) => t("app.serverError.remoteStatus", { detail }),
  invalid_response: () => t("app.serverError.remoteAnswer"),
  "probe.no_token": () => t("app.serverError.noToken"),
  "quota.probe_failed": () => t("app.serverError.quotaRead"),
  sensitive_value: () => t("app.serverError.sensitive"),
};

/** `message` or else `code` in the page's words; `message` when the page knows neither. */
export function serverErrorText(code: string, message = code): string {
  if (Object.hasOwn(messages, message)) return messages[message]();
  const [failed, ...cause] = message.split(": ");
  if (cause.length && Object.hasOwn(caused, failed)) {
    const detail = cause.join(": ");
    return caused[failed](Object.hasOwn(causes, detail) ? causes[detail]() : detail);
  }
  return Object.hasOwn(known, code) ? known[code](message) : message;
}

/** The reason a request failed, for a notice or a banner. */
export function errorText(error: unknown): string {
  if (error instanceof ApiError) return serverErrorText(error.code, error.message);
  if (error instanceof ConnectionError)
    return error.reason === "timeout"
      ? t("app.connection.timeout")
      : t("app.connection.unreachable");
  return error instanceof Error ? error.message : String(error);
}
