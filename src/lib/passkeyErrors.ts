import type { ApiError } from "./api/client.ts";
import { t } from "./i18n.ts";
import { span } from "./time.ts";

/**
 * The person closed the browser's prompt or let it run out, or the page took it back. A password
 * manager that answers in the browser's place may throw a plain Error of the same name.
 */
export const isCancelled = (e: unknown) =>
  e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError");

const texts: Record<string, (e: ApiError) => string> = {
  passkey_exists: () => t("passkeys.error.exists"),
  passkey_limit: () => t("passkeys.error.limit"),
  passkey_refused: () => t("passkeys.error.refused"),
  passkeys_disabled: () => t("passkeys.error.disabled"),
  rate_limited: (e) => t("passkeys.error.busy", { time: span((e.retryAfter ?? 60) * 1000) }),
  sensitive_value: () => t("passkeys.error.sensitive"),
  store_failed: () => t("passkeys.error.unconfirmed"),
};

/** What a passkey route's refusal says; undefined for a code of no passkey route. */
export const passkeyErrorText = (e: ApiError) =>
  Object.hasOwn(texts, e.code) ? texts[e.code](e) : undefined;
