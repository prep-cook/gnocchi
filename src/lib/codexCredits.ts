// The requests that read or use a Codex account's usage resets, read its subscription and change what
// its credits are used for.
import type { Credential } from "./api/credentials.ts";
import { subscriptionEnd, usableResets } from "./codexUsage.ts";
import type { Data } from "./json.ts";
import { ask } from "./providerRequest.ts";

const BACKEND = "https://chatgpt.com/backend-api";
const RESETS = `${BACKEND}/wham/rate-limit-reset-credits`;
const SETTING = "can_consume_personal_credits_chatpass";

const accountId = (a: Credential) => a.id_token?.chatgpt_account_id;

function askCodex(a: Credential, method: string, url: string, body?: Data) {
  const account = accountId(a);
  const header = {
    Authorization: "Bearer $TOKEN$",
    "Content-Type": "application/json",
    "User-Agent": "codex-tui/0.149.1",
    ...(account && { "Chatgpt-Account-Id": account }),
  };
  return ask(a, { method, url, header, body });
}

export const readCodexUsage = (a: Credential) => askCodex(a, "GET", `${BACKEND}/wham/usage`);

export const listCodexResets = async (a: Credential) =>
  usableResets(await askCodex(a, "GET", RESETS));

/** When the subscription ends; undefined where the provider does not say. */
export async function readSubscriptionEnd(a: Credential) {
  const account = accountId(a);
  if (!account) return undefined;
  const url = `${BACKEND}/subscriptions?account_id=${encodeURIComponent(account)}`;
  return subscriptionEnd(await askCodex(a, "GET", url));
}

const outcomes = new Map<unknown, "done" | "nothing" | "gone">([
  ["reset", "done"],
  ["already_redeemed", "done"],
  ["nothing_to_reset", "nothing"],
  ["no_credit", "gone"],
]);

/** Uses the reset `id`; the same `request` again never uses a second one. */
export async function spendCodexReset(a: Credential, id: string, request: string) {
  const body = { redeem_request_id: request, credit_id: id };
  return outcomes.get((await askCodex(a, "POST", `${RESETS}/consume`, body)).code);
}

/** Sets whether credits are used after the limit; the answer is the only place that tells it. */
export async function allowCredits(a: Credential, value: boolean): Promise<boolean> {
  const url = `${BACKEND}/settings/account_user_setting?feature=${SETTING}&value=${value}`;
  const now = (await askCodex(a, "PATCH", url))[SETTING];
  if (typeof now !== "boolean") throw new SyntaxError("no setting in the answer");
  return now;
}
