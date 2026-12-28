// What the key lookup on the sign-in page says of an answer and of a failure.
import { providerName } from "../components/keyFamilies.ts";
import { windowLabel } from "../components/windowLabel.ts";
import { ApiError, ConnectionError } from "../lib/api/client.ts";
import type { KeyUsage } from "../lib/api/keyUsage.ts";
import { t } from "../lib/i18n.ts";
import { compact } from "../lib/compact.ts";
import { expiryWords, percentUsed, stateOf, written } from "../lib/keyWords.ts";
import { windowByLength } from "../lib/quotaWindows.ts";
import { ago, span } from "../lib/time.ts";
import { dollars, usd, usdLeft, usdPercent } from "../lib/usd.ts";

/** What is left of the limit, whichever of the two it counts; null without one. */
function leftOf({ tokens, cost_usd: cost }: KeyUsage) {
  if (tokens)
    return {
      label: t("app.keyLookup.tokensLeft"),
      left: 100 - percentUsed(tokens.used, tokens.limit),
      note: t("app.keyLookup.left", {
        remaining: compact(Math.max(0, tokens.limit - tokens.used)),
        limit: compact(tokens.limit),
      }),
    };
  if (!cost) return null;
  return {
    label: t("app.keyLookup.costLeft"),
    left: 100 - usdPercent(cost.used, cost.limit),
    note: t("app.keyLookup.spent", {
      used: usd(cost.used),
      remaining: usd(usdLeft(cost.used, cost.limit)),
      limit: dollars(cost.limit),
    }),
  };
}

function limitView(usage: KeyUsage) {
  const left = leftOf(usage);
  const reset = usage.resets_at ? written(usage.resets_at) : t("keys.period.never");
  return left && { ...left, reset };
}

/** Null where the server shows none, which leaves the section out. */
function accountsView(accounts: KeyUsage["accounts"], now: number) {
  if (!accounts?.length) return null;
  // One line speaks for all of them, so it gives the age of the oldest report.
  const oldest = Math.min(...accounts.map((account) => Date.parse(account.observed_at)));
  return {
    note: t("app.keyLookup.shared", { age: ago(oldest, now) }),
    providers: accounts.map(({ provider, windows }) => ({
      id: provider,
      name: providerName(provider),
      windows: windows.map(({ seconds, remaining_percent, resets_at }) => {
        const reset = Date.parse(resets_at);
        return {
          seconds,
          label: windowLabel(windowByLength(seconds)),
          left: remaining_percent,
          note: reset > now ? t("app.quota.resetsIn", { time: span(reset - now) }) : "",
        };
      }),
    })),
  };
}

/** The answer in the current language, its times counted from `now`. */
export const usageView = (usage: KeyUsage, now: number) => ({
  state: stateOf(usage.state),
  limit: limitView(usage),
  expiry: expiryWords(usage.expires_at ?? undefined, now),
  accounts: accountsView(usage.accounts, now),
});

/** What a screen reader is told when the answer arrives. */
export function spokenResult(usage: KeyUsage, now: number) {
  const { state, limit } = usageView(usage, now);
  return [state?.word(), limit?.note ?? t("app.keyLookup.noLimit")].filter(Boolean).join(" · ");
}

/** What the key field says of a lookup that failed. */
export function lookupFailure(error: unknown) {
  if (error instanceof ConnectionError)
    return error.reason === "timeout"
      ? t("app.connection.timeout")
      : t("app.connection.unreachable");
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : String(error);
  if (error.status === 401) return t("app.signIn.wrongKey");
  if (error.status === 404) return t("app.keyLookup.noKeys");
  if (error.status === 429)
    return error.retryAfter
      ? t("app.keyLookup.tooMany", { time: span(error.retryAfter * 1000) })
      : t("app.keyLookup.tooManyLater");
  return error.message;
}
